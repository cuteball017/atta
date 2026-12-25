import { NextRequest, NextResponse } from "next/server";
import { BUCKETS } from "@/utils/storage";
import { requireAdmin } from "@/utils/supabaseServer";

export const runtime = "nodejs";

const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;

// NOTE: a stored signature can be neither changed nor deleted (there is no such
// policy in supabase/storage.sql), so we cannot clean up an orphaned file after
// the fact. Instead we never create one: validate + confirm ownership up front,
// write the DB reference FIRST (the upload policy requires it), then upload, and
// roll the DB reference back if the upload fails. The worst case is a harmless,
// self-healing dangling reference — never an un-deletable signature (PII) file.
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    // --- 1) Validate the signature payload (before touching anything). ---
    const signatureData = body.signatureData;
    if (typeof signatureData !== "string" || !signatureData.startsWith("data:image/")) {
      return NextResponse.json({ error: "署名データが無効です" }, { status: 400 });
    }
    const commaIdx = signatureData.indexOf(",");
    if (commaIdx < 0) {
      return NextResponse.json({ error: "署名データが無効です" }, { status: 400 });
    }
    const base64Data = signatureData.slice(commaIdx + 1);
    if (!/^[A-Za-z0-9+/=\s]+$/.test(base64Data)) {
      return NextResponse.json({ error: "署名データが無効です" }, { status: 400 });
    }
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_SIGNATURE_BYTES) {
      return NextResponse.json({ error: "署名サイズが無効です" }, { status: 400 });
    }

    // --- 2) Validate product_id and confirm ownership BEFORE uploading. ---
    const rawPid = body.product_id;
    const pid = typeof rawPid === "string" ? parseInt(rawPid, 10) : rawPid;
    if (typeof pid !== "number" || !Number.isFinite(pid)) {
      return NextResponse.json({ error: "Invalid product_id" }, { status: 400 });
    }

    // RLS scopes this to the caller's facility (foreign / non-existent id → 0
    // rows → 404). We also capture the current sig_url so we can restore it if
    // the upload later fails.
    const { data: owned, error: ownErr } = await supabase
      .from("lost_items")
      .select("id, sig_url")
      .eq("id", pid)
      .maybeSingle();
    if (ownErr) {
      console.error("signatureSave ownership check error:", ownErr);
      return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
    }
    if (!owned) {
      return NextResponse.json({ error: "対象が見つかりません" }, { status: 404 });
    }
    const prevSigUrl: string | null = (owned as { sig_url: string | null }).sig_url ?? null;

    // Random, not a timestamp: access follows the name written in the record, so
    // a name must not be guessable.
    const fileName = `signature_${crypto.randomUUID()}.png`;

    // --- 3) Reserve the association in the DB first. 0 rows affected means the
    //     row vanished between the checks (race) → fail without uploading. ---
    const { data: reserved, error: reserveErr } = await supabase
      .from("lost_items")
      .update({ sig_url: fileName })
      .eq("id", pid)
      .select("id");
    if (reserveErr || !reserved || reserved.length === 0) {
      if (reserveErr) console.error("signatureSave DB update error:", reserveErr);
      return NextResponse.json({ error: "署名の関連付けに失敗しました" }, { status: 500 });
    }

    // --- 4) Upload. On failure, roll the DB reference back to its prior value
    //     so we never leave a reference pointing at a missing file. An existing
    //     signature is never overwritten (upsert: false). ---
    const { error: uploadErr } = await supabase.storage
      .from(BUCKETS.signatures)
      .upload(fileName, buffer, { contentType: "image/png", upsert: false });
    if (uploadErr) {
      console.error("signature upload failed:", uploadErr.message);
      await supabase.from("lost_items").update({ sig_url: prevSigUrl }).eq("id", pid);
      return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
    }

    return NextResponse.json({
      message: "署名保存成功",
      path: fileName,
      fileName,
    });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
