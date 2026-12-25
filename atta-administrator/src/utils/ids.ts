// 共有バリデーション用の ID パターン。
// route.ts はハンドラ以外の export を許さない（ビルドエラーになる）ため、
// 複数ルートで使う正規表現はここに置いて import する。

// RFC 4122 形式の UUID（report_profiles.id など uuid 列の照合前チェックに使用）。
export const UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
