// Excel(.xlsx) ファイルの読み取り（クライアント専用ユーティリティ）。
// CSV と違い xlsx は内部が常に UTF-8 なので、PC のロケール（韓国語Windows等）に
// よる文字コード破損が構造的に起こらない — これが xlsx 直接アップロードの目的。
//
// 出力は parseCsv と同じ string[][]（1行目=ヘッダー）に揃え、以降の
// 列マッピング・検証・プレビューは CSV とまったく同じパイプラインを通す。

// テンプレートの入力シート名。これを最優先で読む。
const INPUT_SHEET = "拾得物";
// 記入例シートは絶対に取り込まない。
const EXAMPLE_SHEET_PREFIX = "記入例";

const pad2 = (n: number) => String(n).padStart(2, "0");

// JS Date → "YYYY/MM/DD" (+ 時刻があれば " HH:MM")。
// SheetJS(cellDates:true) は日付セルをローカル時刻の Date で返すので、
// ローカルの getter で年月日を取り出せばズレない。
function dateToText(d: Date): string {
  const base = `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
  const hasTime = d.getHours() !== 0 || d.getMinutes() !== 0 || d.getSeconds() !== 0;
  return hasTime ? `${base} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : base;
}

export async function parseXlsxFile(file: File): Promise<string[][]> {
  // 重いパーサはファイル選択時にだけ動的ロード（初期バンドルに載せない）。
  const XLSX = await import("xlsx");

  const buf = await file.arrayBuffer();
  // cellDates: 日付セルを数値シリアルではなく Date として受け取る（確実な変換のため）。
  const wb = XLSX.read(buf, { type: "array", cellDates: true });

  // シート選択: 「拾得物」があればそれ。無ければ記入例以外の先頭シート。
  const sheetName =
    wb.SheetNames.find((n) => n === INPUT_SHEET) ??
    wb.SheetNames.find((n) => !n.startsWith(EXAMPLE_SHEET_PREFIX)) ??
    wb.SheetNames[0];
  const ws = sheetName ? wb.Sheets[sheetName] : undefined;
  if (!ws) return [];

  // raw:false → セルの表示形式どおりの文字列（テンプレートの 拾得日 は yyyy/mm/dd、
  // 場所 は文字列書式なので "0203" の先頭ゼロも保たれる）。
  // defval:"" → 空セルを undefined ではなく "" に。
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: false,
    defval: "",
    dateNF: "yyyy/mm/dd",
  });

  // すべて文字列に正規化。Date が素通りしてきた場合も確実にテキスト化する。
  return rows.map((row) =>
    row.map((cell) => {
      if (cell == null) return "";
      if (cell instanceof Date) return dateToText(cell);
      return String(cell);
    })
  );
}

// 拡張子ベースの簡易判定（accept と合わせて .xlsx のみ）。
export function isXlsxFile(file: File): boolean {
  return /\.xlsx$/i.test(file.name);
}
