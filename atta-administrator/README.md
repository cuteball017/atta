# atta-administrator

施設の管理者が、落とし物を探し、返却を記録し、警察に提出する書類を作るアプリです。施設の管理者として登録されたアカウントだけがログインできます。

## 画面

| パス | 内容 |
| --- | --- |
| `/` | 期間、場所、カテゴリーでの検索と、文章で探す AI 検索（45 日以内の登録が対象） |
| `/list` | キーワード検索と絞り込みができる一覧（1 ページ 50 件） |
| `/register` | 写真または手入力での登録。写真からは AI が記録を下書き |
| `/csv-import` | Excel / CSV での一括登録（1 回 500 件まで） |
| `/product-report` | 保管物件届出書の PDF 作成。プレビュー画面で内容を直せる |
| `/login` | ログイン |

検索結果や一覧から落とし物を選ぶと、詳細の確認、編集、返却、ゴミ箱への移動ができます。返却は手渡しと郵送から選び、手渡しでは受け取る方が確認事項（日本語、韓国語、中国語、英語）を読んで署名します。

届出書に印字する氏名、住所、電話番号、提出先の警察署は、右上のメニューの「出力情報の登録」で施設ごとに保存できます。

## 環境変数

`.env.local` に設定します。

| 名前 | 必須 | 内容 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | ○ | Supabase プロジェクトの URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ○ | Supabase の公開用キー（anon） |
| `GOOGLE_API_KEY` | ○ | Gemini の API キー |
| `SESSION_COOKIE_MAX_AGE` | | ログインを保つ秒数。開発時だけ有効で、本番は 8 時間に固定 |

## データベース

スタッフ用アプリと共通です。PGroonga を有効にした Supabase プロジェクトに、次のテーブルを用意します。

| テーブル | 内容 |
| --- | --- |
| `organizations` | 施設 |
| `org_members` | 利用者の所属と役割（`user_id`、`org_id`、`role` = `admin` / `staff`）。自分の行だけを読める RLS を付ける |
| `lost_items` | 落とし物の記録。列は [`schemaReference.sql`](../atta-staff/supabase/schemaReference.sql) を参照 |
| `evaluation_factor` | AI の分析開始から登録完了までの秒数（`lead_time`） |

`lost_items` の RLS は、登録を施設に所属する利用者に、閲覧と更新をその施設の管理者に限ります。`org_id` は、登録した利用者の所属からトリガーで設定します。

続けて、[`supabase`](supabase) フォルダの SQL を Supabase の SQL Editor で実行します。

| ファイル | 内容 |
| --- | --- |
| [`report_profiles.sql`](supabase/report_profiles.sql) | 管理者かどうかを判定する関数、届出書に印字する施設情報 |
| [`search_lost_items.sql`](supabase/search_lost_items.sql) | PGroonga の索引と検索関数 |
| [`management_no.sql`](supabase/management_no.sql) | 管理番号（`2606-0001` 形式）の自動採番 |
| [`storage.sql`](supabase/storage.sql) | 写真と署名の保管場所と、その権限 |

## コマンド

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバーの起動 |
| `npm run build` / `npm run start` | 本番用のビルドと起動 |
| `npm run lint` | コードの検査 |
| `node scripts/generate-csv-template.mjs` | 一括登録用テンプレート（`public/csv_template.xlsx`）の生成 |
