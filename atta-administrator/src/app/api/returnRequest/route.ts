import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

const MAX_TEXT = 500;

function clamp(v: unknown, max: number): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return null;
  return v.length > max ? v.slice(0, max) : v;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// return_at must be a real YYYY-MM-DD calendar date, or absent → null. Reject
// anything else so a crafted value can't pollute the 返却完了 status, the
// 提出書 PDF, or date rendering. The round-trip check also rejects
// shape-valid-but-impossible dates like 2026-02-30.
function normalizeReturnAt(
  v: unknown
): { ok: true; value: string | null } | { ok: false } {
  if (v === undefined || v === null || v === "") return { ok: true, value: null };
  if (typeof v !== "string" || !DATE_RE.test(v)) return { ok: false };
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    return { ok: false };
  }
  return { ok: true, value: v };
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { supabase } = auth;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const product_id = typeof body.product_id === "string" ? parseInt(body.product_id, 10) : body.product_id;
  if (typeof product_id !== "number" || !Number.isFinite(product_id)) {
    return NextResponse.json({ error: "Invalid product_id" }, { status: 400 });
  }

  const applicant = clamp(body.applicant, MAX_TEXT);
  const remarks = clamp(body.remarks, MAX_TEXT);

  const parsedReturnAt = normalizeReturnAt(body.return_at);
  if (!parsedReturnAt.ok) {
    return NextResponse.json({ error: "返却日が無効です" }, { status: 400 });
  }
  const return_at = parsedReturnAt.value;

  // .select("id") returns the affected rows: a foreign or non-existent id
  // matches 0 rows under RLS (no error), which must NOT read as success.
  const { data, error } = await supabase
    .from("lost_items")
    .update({ return_at, applicant, remarks })
    .eq("id", product_id)
    .select("id");

  if (error) {
    return NextResponse.json({ error: "更新に失敗しました" }, { status: 500 });
  }
  if (!data || data.length === 0) {
    return NextResponse.json({ error: "対象が見つかりません" }, { status: 404 });
  }
  return NextResponse.json({ result: "success" });
}
