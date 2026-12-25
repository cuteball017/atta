import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

// 出力プロフィール（提出書の自動入力データ）の一覧取得 / 新規作成。
// このアプリは管理者専用。RLS（is_org_admin）で自施設の admin 行のみに限定される。

const MAX_LEN = 200;

function clampRequired(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  return s.length > MAX_LEN ? s.slice(0, MAX_LEN) : s;
}

export async function GET() {
  // requireAdmin gates non-admins (403). RLS (is_org_admin) scopes rows as a
  // second layer.
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { supabase } = auth;

  const { data, error } = await supabase
    .from("report_profiles")
    .select("id, name, address, phone, police_station, is_default, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
  }
  return NextResponse.json({ profiles: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { supabase, orgId } = auth;

  const body = await req.json().catch(() => null);
  const name = clampRequired(body?.name);
  const address = clampRequired(body?.address);
  const phone = clampRequired(body?.phone);
  const policeStation = clampRequired(body?.police_station);
  const makeDefault = body?.make_default === true;

  if (!name || !address || !phone || !policeStation) {
    return NextResponse.json(
      { error: "すべての項目を入力してください" },
      { status: 400 }
    );
  }

  const { data: created, error } = await supabase
    .from("report_profiles")
    .insert({ org_id: orgId, name, address, phone, police_station: policeStation })
    .select("id, name, address, phone, police_station, is_default, created_at")
    .single();

  if (error || !created) {
    return NextResponse.json({ error: "登録に失敗しました" }, { status: 500 });
  }

  // 明示的に「使用中」指定 or 施設で最初の1件なら default に昇格。
  let shouldDefault = makeDefault;
  if (!shouldDefault) {
    const { count } = await supabase
      .from("report_profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_default", true);
    shouldDefault = (count ?? 0) === 0;
  }
  if (shouldDefault) {
    await supabase.rpc("set_default_report_profile", { p_id: created.id });
    created.is_default = true;
  }

  return NextResponse.json({ profile: created }, { status: 201 });
}
