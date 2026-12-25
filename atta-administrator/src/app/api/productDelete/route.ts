import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const rawId = body.id;
    const id = typeof rawId === "string" ? parseInt(rawId, 10) : rawId;
    if (typeof id !== "number" || !Number.isFinite(id)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    // .select("id") returns the affected rows: a foreign or non-existent id
    // matches 0 rows under RLS (no error), which must NOT read as success.
    const { data, error } = await supabase
      .from("lost_items")
      .update({ trash: true })
      .eq("id", id)
      .select("id");

    if (error) {
      return NextResponse.json({ error: "削除に失敗しました" }, { status: 500 });
    }
    if (!data || data.length === 0) {
      return NextResponse.json({ error: "対象が見つかりません" }, { status: 404 });
    }

    return NextResponse.json({ result: "trashed" });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
