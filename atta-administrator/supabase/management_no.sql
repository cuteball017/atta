-- ============================================================
-- 管理番号 (management_no): 2606-0001 形式
--   = JST の [年下2桁][月2桁] - [その月の連番4桁]
-- 施設(org_id)ごと・月ごとに 0001 から採番。登録時に自動付与。
-- Supabase Dashboard → SQL Editor で上から順に実行してください。
-- ============================================================

-- 1) 管理番号カラムを追加
alter table public.lost_items add column if not exists management_no text;

-- 2) 月別連番カウンター（施設ごと）。内部用テーブル → RLS で直接アクセス遮断。
create table if not exists public.management_counters (
  org_id    uuid not null references public.organizations(id) on delete cascade,
  ym        text not null,            -- "2606"
  last_seq  int  not null default 0,
  primary key (org_id, ym)
);
alter table public.management_counters enable row level security;
-- ポリシーを作らない = 一般ユーザーは直接読み書き不可。
-- トリガー関数を security definer にして、そこからのみ書き込む。

-- 3) INSERT 直前に管理番号を採番するトリガー関数
--    org_id は set_org_id_from_user トリガーでも入るが、実行順に依存しないよう
--    ここでも COALESCE で解決する（NEW.org_id が未設定なら自分で org_members を引く）。
create or replace function public.set_management_no()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_ym  text;
  v_seq int;
begin
  -- すでに値があれば触らない
  if new.management_no is not null and new.management_no <> '' then
    return new;
  end if;

  -- 施設 org_id を確定する。
  -- ユーザーの施設は org_members（user_id → org_id）から引くのが正。
  -- これにより set_org_id_from_user トリガーの実行順に依存しない。
  select org_id into v_org
  from public.org_members
  where user_id = auth.uid()
  limit 1;

  -- 念のためのフォールバック（org_members に無いが行に org_id が来ている場合）
  if v_org is null then
    v_org := new.org_id;
  end if;

  -- org が特定できなければ採番しない（番号なしで登録は通す）
  if v_org is null then
    return new;
  end if;

  -- JST 基準の年月（例: 2606）。
  -- CSVインポート等で created_at（拾得日）が指定されていればその年月で採番し、
  -- 通常登録（created_at = default now()）は現在月で採番する。
  v_ym := to_char(timezone('Asia/Tokyo', coalesce(new.created_at, now())), 'YYMM');

  -- 原子的にカウンターを +1（同時 INSERT でも行ロックで直列化 → 重複なし）
  insert into public.management_counters (org_id, ym, last_seq)
  values (v_org, v_ym, 1)
  on conflict (org_id, ym)
  do update set last_seq = management_counters.last_seq + 1
  returning last_seq into v_seq;

  -- 2606-0001 形式
  new.management_no := v_ym || '-' || lpad(v_seq::text, 4, '0');
  return new;
end;
$$;

-- 4) トリガーを lost_items に付与
drop trigger if exists trg_set_management_no on public.lost_items;
create trigger trg_set_management_no
  before insert on public.lost_items
  for each row
  execute function public.set_management_no();

-- 5) (安全網) 施設内での管理番号重複を防止
create unique index if not exists lost_items_management_no_unique
  on public.lost_items (org_id, management_no)
  where management_no is not null;


-- ============================================================
-- 動作確認
-- ============================================================
-- select id, name, org_id, management_no, created_at
-- from public.lost_items
-- order by created_at desc
-- limit 5;
