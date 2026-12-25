-- =============================================================
-- 日本語あいまい検索 (PGroonga) — column + index + RPC function
-- Supabase Dashboard → SQL Editor で上から順に実行してください。
-- 前提: PGroonga 拡張が有効 / lost_items に name_kana 列を追加済み。
-- =============================================================

-- 0) 「権利主張」列（boolean）を追加する。既定は false（主張なし）。
--    関数は select * で返すので、rights_claim も検索結果に含まれる。
alter table public.lost_items
  add column if not exists rights_claim boolean not null default false;


-- 1) 7列をまとめた検索インデックス。
--    &@ 演算子で複数列をまとめて検索するため、配列のインデックスにする。
--    rights_claim は boolean なので全文検索の対象に含めない。
--    列の構成を変えたときも作り直せるよう、先に drop する。
drop index if exists idx_lost_items_search;

create index if not exists idx_lost_items_search
  on lost_items
  using pgroonga ((array[name, name_kana, brand, color, feature, remarks, place]))
  with (normalizers = 'NormalizerNFKC150("unify_kana", true)');


-- 2) 検索 + 全フィルターを行う RPC 関数。
--    security invoker（既定）なので呼び出したユーザー権限で実行 → RLS が効く。
--    p_q が空なら全文検索条件はスキップ（フィルターのみ）。
--
--    p_categories : 実物カテゴリーの配列（配列内は OR 結合）。null / 空配列 = 全カテゴリー。
--    p_trash      : true = ゴミ箱の物件のみ / false = ゴミ箱を除外。
--    p_returned   : true = 返却完了の物件のみ。
--    ※ 各条件はすべて AND で組み合わさる。
--      例: p_trash=true + ['時計']            → ゴミ箱の中の時計
--          p_returned=true + ['貴重品','時計'] → 返却完了した貴重品または時計
--          p_trash=true + p_returned=true     → 返却完了かつゴミ箱（通常は0件）
create or replace function search_lost_items(
  p_q              text    default '',
  p_categories     text[]  default null,
  p_trash          boolean default false,
  p_returned       boolean default false,
  p_start_date     text    default '',
  p_end_date       text    default '',
  p_hide_completed boolean default false,
  p_place_scope    text    default '',
  p_place_room     text    default '',
  p_limit          int     default 50,
  p_offset         int     default 0
)
returns setof lost_items
language sql
stable
security invoker
-- PGroonga の演算子(&@)は extensions スキーマにあるため search_path に含める。
set search_path = public, extensions
as $$
  select *   -- lost_items の全列（rights_claim を含む）を返す
  from lost_items
  where
    -- ───── ゴミ箱（AND 条件）: 選択時はゴミ箱のみ / 未選択時はゴミ箱を除外 ─────
    (case when p_trash then trash is true
          else (trash is null or trash = false) end)

    -- ───── 返却完了（AND 条件）: 選択時は返却完了の物件のみ ─────
    and (not p_returned or (applicant is not null and return_at is not null))

    -- ───── 返却済み非表示 ─────
    and (not p_hide_completed or applicant is null or return_at is null)

    -- ───── 複数カテゴリー（配列内は OR、他の条件とは AND）─────
    -- 未指定（null / 空配列）= 全カテゴリー。
    and (p_categories is null
         or array_length(p_categories, 1) is null
         or category = any(p_categories))

    -- ───── 期間（JST 基準）─────
    and (p_start_date = '' or created_at >= (p_start_date || 'T00:00:00+09:00')::timestamptz)
    and (p_end_date   = '' or created_at <= (p_end_date   || 'T23:59:59.999+09:00')::timestamptz)

    -- ───── 場所（客室 = 数字のみ）─────
    and case
      when p_place_scope = 'room' then
        case when p_place_room <> '' then place = p_place_room
             else place ~ '^[0-9]+$' end
      when p_place_scope = 'other' then
        (place is null or place !~ '^[0-9]+$')
      else
        case when p_place_room <> '' then
               (place = p_place_room or place is null or place !~ '^[0-9]+$')
             else true end
    end

    -- ───── 全文検索（PGroonga）─────
    -- name / name_kana / brand / color / feature / remarks / place のいずれかに一致。
    -- pgroonga_condition(index_name => ...) を使い、シーケンシャルスキャン時でも
    -- インデックスと同じ正規化器(unify_kana)を適用させる。これを付けないと、
    -- 行数が少ないとき optimizer が seq scan を選び、既定の正規化器になって
    -- ひらがな↔カタカナの同一視が効かなくなる（カタカナ検索が外れる）。
    and (
      p_q = ''
      or array[name, name_kana, brand, color, feature, remarks, place]
           &@ pgroonga_condition(p_q, index_name => 'idx_lost_items_search')
    )
  order by created_at desc
  limit p_limit offset p_offset;
$$;


-- 権限: PostgREST（authenticated ロール）から関数を呼べるようにする。
--（実行権限は既定の設定に依存するため、明示的に付与しておく）
grant execute on function search_lost_items(text, text[], boolean, boolean, text, text, boolean, text, text, int, int)
  to authenticated;


-- 3) 動作確認（任意）
-- select id, name, category from search_lost_items(p_categories := array['時計','文具'], p_limit := 10);
-- select id, name from search_lost_items(p_trash := true, p_categories := array['時計'], p_limit := 10);
-- select id, name from search_lost_items(p_returned := true, p_limit := 10);
-- select id, name, place, rights_claim from search_lost_items(p_q := 'かさ', p_limit := 10);
