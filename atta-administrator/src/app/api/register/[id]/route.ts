import { NextResponse } from "next/server";
import { discardPhotos, putPhoto } from "@/utils/storage";
import { requireAdmin } from "@/utils/supabaseServer";

export const runtime = "nodejs";

interface Params {
  id: string;
}

const MAX_TEXT_LEN = 500;
const MAX_REMARKS_LEN = 2000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

function safeString(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.length > max ? v.slice(0, max) : v;
}

function decodeDataUrlOrBase64(input: string): Uint8Array | null {
  try {
    const commaIdx = input.indexOf(",");
    const payload = commaIdx >= 0 && input.startsWith("data:") ? input.slice(commaIdx + 1) : input;
    if (!/^[A-Za-z0-9+/=\s]+$/.test(payload)) return null;
    const buf = Buffer.from(payload, "base64");
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function POST(req: Request, props: { params: Promise<Params> }) {
  const params = await props.params;
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const { id } = params;
    if (!ID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const name = safeString(body.name, MAX_TEXT_LEN);
    // Hidden hiragana reading of name (kana search only). The client sends "" for
    // manual entry or when the name was edited, so no stale reading is stored.
    const nameKana = safeString(body.name_kana, MAX_TEXT_LEN);
    // Finder's rights: true = 有権 (claim kept), false = 棄権 (waived). Boolean.
    const rightsClaim = body.rights_claim === true;
    const brand = safeString(body.brand, MAX_TEXT_LEN);
    const color = safeString(body.color, MAX_TEXT_LEN);
    const feature = safeString(body.feature, MAX_TEXT_LEN);
    const place = safeString(body.place, MAX_TEXT_LEN);
    const category = safeString(body.category, MAX_TEXT_LEN);
    const remarks = safeString(body.remarks, MAX_REMARKS_LEN);
    const mainImage = typeof body.mainImage === "string" ? body.mainImage : null;
    const additionalImage = typeof body.additionalImage === "string" ? body.additionalImage : null;

    const fileName = `${id}.jpg`;
    const additionalFileName = `add_${id}.jpg`;
    const isSample = id === "sample_pic";

    // Idempotency: if a row already exists for this draft id, treat as
    // already-registered. Stops double-submits at the DB layer regardless
    // of any client guard glitches.
    // Only meaningful for unique per-draft filenames — "sample_pic" is shared
    // by every photo-less registration (manual form, CSV import), so matching
    // on it would wrongly flag unrelated rows as duplicates.
    if (!isSample) {
      const { data: existing } = await supabase
        .from("lost_items")
        .select("id")
        .eq("img_url", fileName)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({
          response: "already_registered",
          id: existing.id,
        });
      }
    }

    // Sample picture path: no image upload, just insert the row.
    if (isSample) {
      const { error } = await supabase.from("lost_items").insert({
        name,
        name_kana: nameKana,
        rights_claim: rightsClaim,
        brand,
        color,
        feature,
        place,
        img_url: "sample_pic",
        category,
        remarks,
        add_img_url: null,
      });
      if (error) {
        return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
      }
      return NextResponse.json({ response: "success", hasAddImage: false });
    }

    // Main image is required for non-sample registrations.
    if (!mainImage) {
      return NextResponse.json({ error: "メイン画像が必要です" }, { status: 400 });
    }
    const mainBytes = decodeDataUrlOrBase64(mainImage);
    if (!mainBytes) {
      return NextResponse.json({ error: "Invalid main image" }, { status: 400 });
    }

    const addBytes = additionalImage ? decodeDataUrlOrBase64(additionalImage) : null;
    if (additionalImage && !addBytes) {
      return NextResponse.json({ error: "Invalid additional image" }, { status: 400 });
    }

    // Photos stored by THIS request, i.e. what a failed insert has to undo.
    const created: string[] = [];

    // 1) Store the main photo. A taken name is only fine when it is our own
    //    earlier upload for this draft; anything else is refused.
    const main = await putPhoto(supabase, fileName, mainBytes);
    if (main === "taken") {
      return NextResponse.json({ error: "保存に失敗しました" }, { status: 409 });
    }
    if (main === "failed") {
      return NextResponse.json(
        { error: "メイン画像のアップロードに失敗しました" },
        { status: 500 }
      );
    }
    if (main === "created") created.push(fileName);

    // 2) Optionally store the additional photo. Failure here is non-fatal —
    //    we continue with add_img_url = null so the user's data isn't lost.
    let addImgUrl: string | null = null;
    if (addBytes) {
      const add = await putPhoto(supabase, additionalFileName, addBytes);
      if (add === "created" || add === "reused") addImgUrl = additionalFileName;
      if (add === "created") created.push(additionalFileName);
    }

    // 3) DB insert. On failure, remove the photos we just stored so we don't
    //    leave orphans behind.
    const { error } = await supabase.from("lost_items").insert({
      name,
      name_kana: nameKana,
      rights_claim: rightsClaim,
      brand,
      color,
      feature,
      place,
      img_url: fileName,
      category,
      remarks,
      add_img_url: addImgUrl,
    });

    if (error) {
      await discardPhotos(supabase, created);
      return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
    }

    return NextResponse.json({ response: "success", hasAddImage: !!addImgUrl });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
