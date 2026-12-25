-- ============================================================
-- 写真・署名の保管 (Supabase Storage)
--   原本は Supabase Storage に置き、レコード (lost_items) と同じ RLS で守る。
--   管理者アプリ (atta-administrator) とスタッフアプリ (atta-staff) の共通設定。
--     lost-item-pics : 物品の写真（<id>.jpg / add_<id>.jpg）
--     signatures     : 返却時の署名（signature_<id>.png）
--   Cloudflare R2 は夜間バックアップの複製先で、どちらのアプリからも触らない
--   （atta-staff/workers/backup-sync）。
-- 前提: org_members / lost_items と、その RLS は作成済み。
-- Supabase Dashboard → SQL Editor で上から順に実行してください（再実行可）。
-- ============================================================

-- 0) 最初に、すでにあるポリシーを確認する。
--    ポリシーは OR で効くので、同じバケットに緩いポリシーがあると、下の制限を
--    すり抜ける。見つかったら drop policy で消しておく。
-- select policyname, cmd, roles, qual, with_check
-- from pg_policies
-- where schemaname = 'storage' and tablename = 'objects';

-- 1) バケット（非公開）。容量と形式の上限は API 側の検証と揃える。
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('lost-item-pics', 'lost-item-pics', false, 10485760,
   array['image/jpeg', 'image/png', 'image/webp']),
  ('signatures', 'signatures', false, 2097152,
   array['image/png'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2) その写真がどこかの登録で使われているか。
--    スタッフは lost_items を読めないため、判定だけを security definer で行う。
--    API に公開されない private スキーマに置く。
create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.is_photo_registered(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.lost_items
    where img_url = p_key or add_img_url = p_key
  );
$$;

revoke all on function private.is_photo_registered(text) from public;
grant execute on function private.is_photo_registered(text) to authenticated;

-- 3) 写真のポリシー
--    ※ ファイル名は必ず objects.name と書く。副問い合わせの中で name だけだと
--      lost_items.name（品名）の意味になり、判定が壊れる。

-- 3-1) 保存: 施設に所属するユーザー（管理者・スタッフ）。
--      アプリが付ける形の名前だけを受け付ける。
drop policy if exists "lost_item_pics_insert" on storage.objects;
create policy "lost_item_pics_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'lost-item-pics'
    and objects.name ~ '^(add_)?[A-Za-z0-9_-]{1,128}\.jpg$'
    and exists (
      select 1 from public.org_members om
      where om.user_id = (select auth.uid())
    )
  );

-- 3-2) 閲覧（署名付きURLの発行）: 自分が読める登録に使われている写真だけ。
--      lost_items の RLS がそのまま効くので、その施設の管理者に限られる。
drop policy if exists "lost_item_pics_select" on storage.objects;
create policy "lost_item_pics_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'lost-item-pics'
    and exists (
      select 1 from public.lost_items li
      where li.img_url = objects.name or li.add_img_url = objects.name
    )
  );

-- 3-3) 後始末: 写真の保存後に登録が失敗したとき、本人が取り消せるようにする。
--      対象はまだ登録に使われていない自分の写真だけ。登録済みの写真は誰も消せない。
--      （Storage の削除には select と delete の両方の許可が要る）
drop policy if exists "lost_item_pics_select_own_unregistered" on storage.objects;
create policy "lost_item_pics_select_own_unregistered" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'lost-item-pics'
    and owner_id = (select auth.uid()::text)
    and not private.is_photo_registered(objects.name)
  );

drop policy if exists "lost_item_pics_delete_own_unregistered" on storage.objects;
create policy "lost_item_pics_delete_own_unregistered" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'lost-item-pics'
    and owner_id = (select auth.uid()::text)
    and not private.is_photo_registered(objects.name)
  );

-- 4) 署名のポリシー
--    先に lost_items.sig_url へファイル名を書いた登録があるときだけ、保存・閲覧できる。
--    update / delete のポリシーは作らない = 保存した署名は変更も削除もできない。
drop policy if exists "signatures_insert" on storage.objects;
create policy "signatures_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'signatures'
    and objects.name ~ '^signature_[A-Za-z0-9_-]{1,64}\.png$'
    and exists (
      select 1 from public.lost_items li
      where li.sig_url = objects.name
    )
  );

drop policy if exists "signatures_select" on storage.objects;
create policy "signatures_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'signatures'
    and exists (
      select 1 from public.lost_items li
      where li.sig_url = objects.name
    )
  );
