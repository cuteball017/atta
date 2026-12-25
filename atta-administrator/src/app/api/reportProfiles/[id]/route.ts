import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";
import { UUID_RE } from "@/utils/ids";

// 出力プロフィールの更新 / 削除。RLS（is_org_admin）で自施設の admin 行のみ。
// params.id は report_profiles 行そのものの UUID。RLS が最終防衛線だが、他ルート
// （register の ID_RE、photo の KEY_RE）と揃えて不正な id は DB に触れる前に 400 で
// 弾く（UUID でない値を uuid 列に照合すると Postgres が型エラー → 本来 400 相当なのに
// 500 になるのを防ぐ）。

const MAX_LEN = 200;

function clampRequired(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  return s.length > MAX_LEN ? s.slice(0, MAX_LEN) : s;
}

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { supabase } = auth;

  if (!UUID_RE.test(params.id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const name = clampRequired(body?.name);
  const address = clampRequired(body?.address);
  const phone = clampRequired(body?.phone);
  const policeStation = clampRequired(body?.police_station);

  if (!name || !address || !phone || !policeStation) {
    return NextResponse.json(
      { error: "すべての項目を入力してください" },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("report_profiles")
    .update({ name, address, phone, police_station: policeStation })
    .eq("id", params.id)
    .select("id, name, address, phone, police_station, is_default, created_at")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "更新に失敗しました" }, { status: 500 });
  }
  return NextResponse.json({ profile: data });
}

export async function DELETE(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { supabase } = auth;

  if (!UUID_RE.test(params.id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const { error } = await supabase
    .from("report_profiles")
    .delete()
    .eq("id", params.id);

  if (error) {
    return NextResponse.json({ error: "削除に失敗しました" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
