# atta

ホテルや商業施設などに届いた落とし物を、写真での登録から返却、警察に提出する書類の作成まで、まとめて管理する Web アプリです。

写真を撮ると、AI が品名や色などの記録を下書きします。問い合わせには検索と一覧ですぐに答えられ、警察に提出する書類も登録済みの記録から作れます。書く、探す、書き写す手間を減らし、スタッフがお客様への対応に使える時間を増やすことが目的です。

## 構成

スタッフ用と管理者用の 2 つのアプリが、1 つの Supabase プロジェクトを共有します。スタッフが登録した落とし物は、そのまま管理者の一覧に並びます。

| フォルダ | 利用者 | 役割 |
| --- | --- | --- |
| [`atta-staff`](atta-staff/README.md) | 現場のスタッフ | 落とし物を撮影し、内容を確認して登録する |
| [`atta-administrator`](atta-administrator/README.md) | 施設の管理者 | 落とし物を探し、返却を記録し、書類を作る |

```mermaid
flowchart LR
  staffUser(["スタッフ"]) --> staff["atta-staff<br/>Cloudflare Workers"]
  adminUser(["管理者"]) --> admin["atta-administrator<br/>Vercel"]
  staff --> gemini["Gemini"]
  admin --> gemini
  staff --> supabase[("Supabase<br/>PostgreSQL / Auth / Storage")]
  admin --> supabase
  supabase -->|"毎晩、差分だけ"| backup["backup-sync<br/>Cloudflare Workers"]
  backup --> r2[("Cloudflare R2")]
```

## 主な機能

**スタッフ用**

- 撮影した写真から、品名、ブランド、色、特徴を AI が下書き
- 写真を使わない手入力での登録
- 拾得者が権利を主張するかどうかの記録
- 日本語、韓国語、英語、中国語の表示切り替え

**管理者用**

- キーワード、期間、場所、カテゴリーでの検索
- 「黒い革の財布」のような文章で探す AI 検索
- 手渡しと郵送での返却の記録（手渡しでは 4 か国語の確認事項と署名に対応）
- 保管物件届出書の PDF 作成
- Excel / CSV での一括登録
- 施設ごと、月ごとの管理番号の自動採番

どちらもスマートフォンのホーム画面に追加して、アプリのように使えます。

## 設計のポイント

### 1. 表記ゆれに強い日本語検索

落とし物は登録する人と探す人が違うため、「傘」「かさ」「カサ」のように表記が分かれます。PostgreSQL の拡張機能 PGroonga を使い、品名、読みがな、ブランド、色、特徴、備考、場所の 7 列をまとめて検索します。ひらがなとカタカナは同じ文字として扱い、漢字の品名は、写真を読み取る AI が付けた読みがなで見つけます。

行数が少ないと PostgreSQL が索引を使わず、この設定が効かないことがあります。検索のたびに参照する索引を指定し、行数に左右されず同じ結果が返るようにしています。

→ [`search_lost_items.sql`](atta-administrator/supabase/search_lost_items.sql)

### 2. BFF と Valet Key パターン

2 つのアプリは、それぞれ専用のサーバー層（BFF）を持ちます。登録、検索、AI の呼び出しは必ずこの層を通り、ログインと権限を確認してから実行します。AI の秘密キーはブラウザに渡りません。

写真の表示だけは、サーバーに中継させません。BFF が閲覧権限を確認して 65 分間有効な署名付き URL を発行し、ブラウザがストレージから直接受け取ります。一覧 1 ページで最大 50 枚になる画像の転送をサーバーから切り離しながら、保管先は非公開のまま保てます。

→ [`photo/[id]/route.ts`](atta-administrator/src/app/api/photo/%5Bid%5D/route.ts)、[`storage.ts`](atta-administrator/src/utils/storage.ts)

### 3. 記録と画像の一元管理と、夜間の複製

写真と署名は、記録と同じ Supabase に保存し、同じ権限の仕組みで守ります。毎晩、差分だけを Cloudflare R2 に複製します。

R2 は障害に備えた控えであり、社内報告などの事務手続きで画像を渡す入口でもあります。R2 の閲覧権限だけを共有するため、日々の業務で使うデータベースやストレージを外部に開く必要がありません。

→ [`storage.sql`](atta-administrator/supabase/storage.sql)、[`backup-sync`](atta-staff/workers/backup-sync/index.ts)

### 4. 施設ごとのデータ分離

記録、写真、署名は施設ごとに分け、PostgreSQL の RLS（行単位のアクセス制御）で守ります。どちらのアプリも利用者本人のセッションでデータベースに接続し、RLS を無視できる `service_role` キーは使いません。

## 使用技術

| 分類 | 技術 |
| --- | --- |
| 言語 | TypeScript、SQL |
| フレームワーク | Next.js、React |
| データベース、認証、ストレージ | Supabase（PostgreSQL、Auth、Storage） |
| 全文検索 | PGroonga |
| AI | Gemini（写真の読み取り、文章での検索） |
| 画像の複製先 | Cloudflare R2 |
| 公開環境 | Vercel（管理者用）、Cloudflare Workers（スタッフ用、夜間の複製） |

## フォルダ構成

```text
atta
├─ atta-administrator        管理者用アプリ
│  ├─ src/app                画面と API
│  ├─ src/components         画面の部品
│  ├─ src/utils              認証、ストレージ、AI などの共通処理
│  ├─ scripts                一括登録用テンプレートの生成
│  └─ supabase               検索関数、採番、権限の SQL
└─ atta-staff                スタッフ用アプリ
   ├─ src/app                画面と API
   ├─ src/components         画面の部品
   ├─ src/messages           4 言語の表示文
   ├─ src/utils              認証、ストレージ、AI などの共通処理
   ├─ supabase               lost_items の列の一覧
   └─ workers/backup-sync    夜間の複製
```

## セットアップ

Node.js 24、Supabase のプロジェクト、Gemini の API キーを使います。スタッフ用アプリの公開と夜間の複製には、Cloudflare のアカウントも必要です。

1. Supabase にテーブルと SQL を用意します（[手順](atta-administrator/README.md#データベース)）。
2. 各アプリのフォルダに `.env.local` を作り、環境変数を設定します（[管理者用](atta-administrator/README.md#環境変数)、[スタッフ用](atta-staff/README.md#環境変数)）。
3. 各アプリのフォルダで起動します。

```bash
# 管理者用: http://localhost:3000
cd atta-administrator
npm ci
npm run dev
```

```bash
# スタッフ用: http://localhost:3001
cd atta-staff
npm ci
npm run dev -- -p 3001
```
