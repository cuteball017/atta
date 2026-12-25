// CSVファイルの読み取り（クライアント専用ユーティリティ）。

// RFC 4180 準拠のステートマシン。引用符で囲まれたフィールド内の
// カンマ・改行・"" エスケープを正しく扱う（Excelの備考セルに改行が
// 入っていても壊れない）。行区切りは CRLF / LF 両対応。
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (ch === "\r") {
      // CRLF の CR。引用符外の単独 CR も行区切りとしては扱わず読み飛ばす。
      i++;
      continue;
    }
    if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
      continue;
    }
    field += ch;
    i++;
  }
  row.push(field);
  rows.push(row);
  return rows;
}

// 文字コード判別つきデコード。対応は日本語環境の2種のみ:
//   ① UTF-8 BOM あり（Excelの「CSV UTF-8」保存）→ BOM を落として UTF-8
//   ② UTF-8 として厳密デコード成功 → UTF-8
//   ③ 失敗 → Shift_JIS（日本語Windowsの「CSV(コンマ区切り)」保存。
//      SJISの日本語はほぼ必ず不正なUTF-8列を含むため誤判定しにくい）
// 韓国語Windows等の CP949 保存は対象外 — CP949 に無い日本語文字（称・徴・権・ー
// など）が保存時点で「?」に置換され復元不可能なため、読めても意味がない。
// その場合はページ側が「CSV UTF-8 で保存し直し」を案内する。
export async function decodeCsvFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("shift_jis").decode(bytes);
    } catch {
      // shift_jis 未対応環境の最終手段（置換文字が混ざる可能性あり）。
      return new TextDecoder("utf-8").decode(bytes);
    }
  }
}
