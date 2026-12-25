import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";
import { UUID_RE } from "@/utils/ids";

// このプロフィールを「使用中（PDF 自動入力に使う）」に設定する。
// set_default_report_profile は同一施設内で1件に保つ原子的入替（security invoker
// なので RLS = admin のみが効く）。
export async function POST(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { supabase } = auth;

  if (!UUID_RE.test(params.id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const { error } = await supabase.rpc("set_default_report_profile", {
    p_id: params.id,
  });

  if (error) {
    return NextResponse.json({ error: "設定に失敗しました" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
