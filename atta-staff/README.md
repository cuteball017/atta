# atta-staff

現場のスタッフが、落とし物を撮影して登録するアプリです。登録に専念できるよう、一覧や編集の画面はありません。

写真を撮ると AI が品名、ブランド、色、特徴を下書きするので、内容を確認し、場所とカテゴリーを加えて登録します。現金は、金種ごとの枚数を入力すると合計を計算します。

## 画面

| パス | 内容 |
| --- | --- |
| `/` | ホーム。写真での登録と手入力での登録を選ぶ |
| `/register/camera` | 撮影 |
| `/register/new` | AI の下書きの確認と、残りの項目の入力 |
| `/register/done` | 登録の完了 |
| `/settings` | アカウントの確認とログアウト |
| `/login` | ログイン |
| `/auth/mfa` | 2 段階認証のコード入力と、認証アプリの登録 |

表示は日本語、韓国語、英語、中国語に切り替えられます。表示文は [`src/messages`](src/messages) にまとめています。

## 環境変数

開発時は `.env.local` に設定します。

| 名前 | 必須 | 内容 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | ○ | Supabase プロジェクトの URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ○ | Supabase の公開用キー（anon） |
| `GEMINI_API_KEY` | ○ | Gemini の API キー |
| `GEMINI_MODEL` | | 使用するモデル。既定は `gemini-2.5-flash` |
| `REMEMBER_DEVICE_SECRET` | 2 段階認証を使う場合 | 「この端末を記憶する」の Cookie に署名する秘密の文字列 |
| `REMEMBER_DEVICE_DAYS` | | 端末を記憶する日数。既定は 14 |
| `MFA_ISSUER` | | 認証アプリに表示する名前。既定は `atta-staff` |

Cloudflare Workers で公開するときは、`NEXT_PUBLIC_` で始まる値をビルド時に、それ以外の秘密の値を `npx wrangler secret put <名前>` で設定します。

データベースは管理者用アプリと共通です。用意の手順は [atta-administrator の README](../atta-administrator/README.md#データベース) にまとめています。

## 2 段階認証

認証アプリ（TOTP）による 2 段階認証に対応しています。[`src/utils/mfaPolicy.ts`](src/utils/mfaPolicy.ts) の `MFA_ENFORCED` を `true` にすると、すべてのスタッフに 6 桁のコードの入力を求めます。`false` のときはパスワードだけでログインします。

## 夜間の複製

[`workers/backup-sync`](workers/backup-sync/index.ts) は、Supabase Storage の写真と署名を Cloudflare R2 に複製する Worker です。

- 毎晩 1 時台（日本時間）に 6 分おきで動き、R2 にまだないファイルだけを複製します。
- 途中で失敗しても、次の実行で残りを複製します。
- R2 のファイルは上書きも削除もしないため、Supabase 側で写真が失われても控えは残ります。
- 1 時 58 分に両方のファイルを照合し、結果を healthchecks.io と Slack に通知します（任意）。
- 設定を切り替えると、R2 から Supabase へ写真を戻せます。

設定、必要な秘密の値、復元のコマンドは [`wrangler.jsonc`](workers/backup-sync/wrangler.jsonc) に記載しています。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバーの起動 |
| `npm run build` | 本番用のビルド |
| `npm run lint` | コードの検査 |
| `npm run preview` | Workers と同じ環境での動作確認 |
| `npm run deploy` | Cloudflare Workers への公開 |
| `npx wrangler deploy -c workers/backup-sync/wrangler.jsonc` | 夜間の複製の公開 |
