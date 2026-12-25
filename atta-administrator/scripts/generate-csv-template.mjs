// 拾得物一括登録用の Excel テンプレート (public/csv_template.xlsx) を生成する。
//   実行: node scripts/generate-csv-template.mjs
// 列名は src/utils/csvImport.ts の CSV_COLUMNS と一致させること。
// 入力補助:
//   - 権利   : 棄権/有権 のドロップダウン（空欄可 = 棄権として登録）
//   - 拾得日 : yyyy/mm/dd 表示形式 + 1990/1/1〜今日の入力規則（空欄可 = 登録時の日時）
//   - 場所   : 文字列書式（"0203" の先頭ゼロが消えないように）
import ExcelJS from "exceljs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, "..", "public", "csv_template.xlsx");

// テンプレート本体で入力規則を張る行数（2行目〜501行目 = 最大500行）
const DATA_ROWS = 500;

const wb = new ExcelJS.Workbook();
wb.creator = "Atta";

// ───────── 入力用シート ─────────
const ws = wb.addWorksheet("拾得物");

ws.columns = [
  { header: "名称", width: 22 },
  { header: "カテゴリー", width: 16 },
  { header: "拾得日", width: 14, style: { numFmt: "yyyy/mm/dd" } },
  { header: "場所", width: 14, style: { numFmt: "@" } },
  { header: "ブランド名", width: 16 },
  { header: "色", width: 10 },
  { header: "特徴", width: 24 },
  { header: "権利", width: 10 },
  { header: "備考", width: 30 },
];

const headerRow = ws.getRow(1);
headerRow.font = { bold: true };
headerRow.fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFDF2F4" },
};
ws.views = [{ state: "frozen", ySplit: 1 }];

// 拾得日: type:"date" だと exceljs が数式文字列を日付変換して NaN になるため、
// TODAY() を使える custom 数式で範囲指定する（範囲先頭セル基準の相対参照は
// Excel が行ごとに自動調整する）。
ws.dataValidations.add(`C2:C${DATA_ROWS + 1}`, {
  type: "custom",
  allowBlank: true,
  formulae: ["AND(ISNUMBER(C2),C2>=DATE(1990,1,1),C2<=TODAY())"],
  showErrorMessage: true,
  errorTitle: "拾得日",
  error:
    "1990年以降〜今日までの日付を入力してください。空欄の場合は登録した時点の日時になります。",
});
ws.dataValidations.add(`H2:H${DATA_ROWS + 1}`, {
  type: "list",
  allowBlank: true,
  formulae: ['"棄権,有権"'],
  showErrorMessage: true,
  errorTitle: "権利",
  error: "「棄権」か「有権」を選択してください。空欄の場合は棄権になります。",
});

// ───────── 記入例シート ─────────
// CSV保存時は選択中のシートだけが書き出されるので、このシートが混入することはない。
const ex = wb.addWorksheet("記入例");
ex.columns = ws.columns.map((c) => ({ header: c.header, width: c.width }));
ex.getRow(1).font = { bold: true };
ex.getRow(1).fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFDF2F4" },
};
ex.addRow([
  "ワイヤレスイヤホン（左のみ）",
  "イヤホン",
  "2026/03/14",
  "0203",
  "SONY",
  "白",
  "ケース入り・小傷あり",
  "棄権",
  "フロント裏の棚で保管",
]);
ex.addRow([
  "腕時計",
  "時計",
  "2026/03/15 18:30",
  "レストラン",
  "SEIKO",
  "銀",
  "革ベルト",
  "有権",
  "",
]);
ex.addRow([]);
const notes = [
  "◆ 入力は「拾得物」シートに行い、このファイル（.xlsx）をそのままアップロードしてください（CSV保存も可）。",
  "◆ 必須: 名称・カテゴリー。拾得日と権利は空欄でも登録できます。",
  "◆ 拾得日: 空欄 = 登録した時点の日時。時刻まで書くとその時刻で登録されます。",
  "◆ 権利: 空欄 = 棄権。",
  "◆ カテゴリー: モバイル機器 / 周辺機器 / 時計 / 文具 / 書籍・書類 / 衣類・靴下 / イヤホン / 日用品・雑貨 / 飲食物 / 貴重品",
  "◆ 一度に登録できるのは最大500行です。",
];
for (const n of notes) {
  const row = ex.addRow([n]);
  row.getCell(1).font = { color: { argb: "FF888888" }, size: 10 };
}

await wb.xlsx.writeFile(OUT);
console.log("generated:", OUT);
