-- ============================================================
-- 出力プロフィール (report_profiles)
--   PDF（提出書）に自動入力する 氏名・住所・電話・提出先警察署 を
--   施設(org_id)ごとに登録。設定・利用とも「その施設の管理者(admin)」のみ。
--   ※このアプリ自体が管理者専用。スタッフ(role <> 'admin')はログイン不可
--     （ログイン時に role を確認して弾く / 下記 my_admin_org を使用）。
-- 前提: organizations / org_members(user_id, org_id, role) は作成済み。
-- Supabase Dashboard → SQL Editor で上から順に実行してください。
-- ============================================================

-- 1) 権限ヘルパー（security invoker = 呼び出しユーザー権限で実行）
--    org_members に「自分の行は読める」ポリシー using (user_id = auth.uid()) が
--    あるので invoker で十分。owner 権限を借りない分だけ最小権限で安全。
--    ・is_org_admin(org)   : 呼び出しユーザーが その org の admin か？（RLS で使用）
--    ・my_admin_org()      : 呼び出しユーザーが admin である org_id（無ければ null）
--                            → ログインゲート / API の所属解決に使用
create or replace function public.is_org_admin(p_org uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.org_members
    where user_id = auth.uid()
      and org_id  = p_org
      and role    = 'admin'
  );
$$;

create or replace function public.my_admin_org()
returns uuid
language sql
stable
security invoker
set search_path = public
as $$
  select org_id
  from public.org_members
  where user_id = auth.uid()
    and role    = 'admin'
  limit 1;
$$;

-- 2) テーブル
create table if not exists public.report_profiles (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations(id) on delete cascade,
  name           text not null,   -- 氏名又は名称
  address        text not null,   -- 住所又は所在地
  phone          text not null,   -- 電話番号その他の連絡先
  police_station text not null,   -- 提出先警察署（例: 大阪府〇〇警察署長）
  is_default     boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- 施設ごとに「使用中(default)」は1件まで（安全網。API でも入替を保証）
create unique index if not exists report_profiles_one_default
  on public.report_profiles (org_id)
  where is_default;

create index if not exists report_profiles_org_idx
  on public.report_profiles (org_id, created_at);

-- 3) org_id を呼び出しユーザーの施設で確定（クライアントからの詐称防止）
--    + updated_at を自動更新。invoker でも org_members の自分の行は読めるので十分。
--    （org_id を偽装して渡しても、RLS の with check (is_org_admin) で弾かれる）
create or replace function public.set_report_profile_meta()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.org_id is null then
    select org_id into new.org_id
    from public.org_members
    where user_id = auth.uid()
    limit 1;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_set_report_profile_meta on public.report_profiles;
create trigger trg_set_report_profile_meta
  before insert or update on public.report_profiles
  for each row execute function public.set_report_profile_meta();

-- 4) RLS — その施設の admin だけが読み書きできる
alter table public.report_profiles enable row level security;

drop policy if exists report_profiles_select on public.report_profiles;
create policy report_profiles_select on public.report_profiles
  for select to authenticated
  using (public.is_org_admin(org_id));

drop policy if exists report_profiles_insert on public.report_profiles;
create policy report_profiles_insert on public.report_profiles
  for insert to authenticated
  with check (public.is_org_admin(org_id));

drop policy if exists report_profiles_update on public.report_profiles;
create policy report_profiles_update on public.report_profiles
  for update to authenticated
  using (public.is_org_admin(org_id))
  with check (public.is_org_admin(org_id));

drop policy if exists report_profiles_delete on public.report_profiles;
create policy report_profiles_delete on public.report_profiles
  for delete to authenticated
  using (public.is_org_admin(org_id));

-- 5) 「使用中」を切り替える RPC（同一施設内で1件に保つ原子的入替）
--    security invoker → 呼び出しユーザー権限で実行 → RLS（admin のみ）が効く。
create or replace function public.set_default_report_profile(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid;
begin
  select org_id into v_org
  from public.report_profiles
  where id = p_id;

  if v_org is null then
    raise exception 'profile not found';
  end if;

  update public.report_profiles
    set is_default = false
    where org_id = v_org and is_default and id <> p_id;

  update public.report_profiles
    set is_default = true
    where id = p_id;
end;
$$;

-- ============================================================
-- 動作確認（任意）
-- ============================================================
-- select public.my_admin_org();                 -- admin なら org_id、違えば null
-- select * from public.report_profiles;          -- admin は自施設の行だけ見える
