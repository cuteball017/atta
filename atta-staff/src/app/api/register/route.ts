import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireUser } from "@/utils/supabaseServer";
import { putPhoto, safeDeletePhoto } from "@/utils/storage";
import { dataUrlToBytes } from "@/utils/serverImage";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TEXT = 500;
const MAX_REMARKS = 2000;

function clamp(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const t = v.trim();
  return t.length > max ? t.slice(0, max) : t;
}

// Register a found item into the shared `lost_items` table.
//
// The registration fields map 1:1 to the columns of lost_items:
//   name, brand, color, feature, place, category, remarks, img_url,
//   add_img_url
// Status is implicit — a freshly inserted row (trash/applicant/return_at all
// null) is "保管中".
//
// The INSERT runs through the signed-in user's session (RLS-enforced), matching
// how the admin app writes — no service-role key needed.
export async function POST(req: Request) {
  try {
    const auth = await requireUser();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    // Category is required, the rest (incl. name) optional.
    const name = clamp(body.name, MAX_TEXT);
    // Hidden hiragana reading of name (search-only). Client sends "" for manual
    // entry or when name was edited, so no stale/wrong reading is ever stored.
    const nameKana = clamp(body.name_kana, MAX_TEXT);
    // Finder's rights — true = 有権 (claim kept), false = 棄権 (waived). Stored as
    // a boolean; defaults to false when absent/not true.
    const rightsClaim = body.rights_claim === true;
    const category = clamp(body.category, MAX_TEXT);
    if (!category) {
      return NextResponse.json(
        { error: "カテゴリーを入力してください。" },
        { status: 400 }
      );
    }

    const brand = clamp(body.brand, MAX_TEXT);
    const color = clamp(body.color, MAX_TEXT);
    const feature = clamp(body.feature, MAX_TEXT);
    const place = clamp(body.place, MAX_TEXT);
    const remarks = clamp(body.remarks, MAX_REMARKS);

    // Optional main photo. Manual (no-photo) registrations are allowed.
    let imgKey: string | null = null;
    if (typeof body.image === "string" && body.image.length > 0) {
      const bytes = dataUrlToBytes(body.image);
      if (!bytes) {
        return NextResponse.json({ error: "Invalid image" }, { status: 400 });
      }
      const key = `${randomUUID()}.jpg`;
      try {
        imgKey = await putPhoto(supabase, key, bytes);
      } catch (e) {
        console.error("[register] main photo upload failed:", e);
        return NextResponse.json(
          { error: "画像のアップロードに失敗しました。" },
          { status: 502 }
        );
      }
    }

    // Optional additional photo → add_img_url.
    let addImgKey: string | null = null;
    if (typeof body.additionalImage === "string" && body.additionalImage.length > 0) {
      const bytes = dataUrlToBytes(body.additionalImage);
      if (!bytes) {
        if (imgKey) await safeDeletePhoto(supabase, imgKey);
        return NextResponse.json(
          { error: "Invalid additional image" },
          { status: 400 }
        );
      }
      const key = `add_${randomUUID()}.jpg`;
      try {
        addImgKey = await putPhoto(supabase, key, bytes);
      } catch (e) {
        console.error("[register] additional photo upload failed:", e);
        // Non-fatal would lose the user's data silently; treat as an error and
        // roll back the main image so the submit can be retried cleanly.
        if (imgKey) await safeDeletePhoto(supabase, imgKey);
        return NextResponse.json(
          { error: "画像のアップロードに失敗しました。" },
          { status: 502 }
        );
      }
    }

    // No-photo (manual/text) registration stores the "sample_pic" sentinel, so
    // the admin app's photo proxy serves /sample.png instead of showing a
    // broken/empty image for these rows.
    const { error } = await supabase.from("lost_items").insert({
      name,
      name_kana: nameKana,
      rights_claim: rightsClaim,
      brand,
      color,
      feature,
      place,
      category,
      remarks,
      img_url: imgKey ?? "sample_pic",
      add_img_url: addImgKey,
    });

    if (error) {
      console.error("[register] lost_items insert error:", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
      });
      // Take the photos back so a failed insert doesn't leave junk behind.
      if (imgKey) await safeDeletePhoto(supabase, imgKey);
      if (addImgKey) await safeDeletePhoto(supabase, addImgKey);
      return NextResponse.json(
        { error: "登録に失敗しました。" },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
