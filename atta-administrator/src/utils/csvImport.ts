// CSV 一括登録の共有バリデーション。
// /csv-import ページ（プレビュー検証）と /api/csvImport（サーバー再検証）の
// 両方がこのモジュールを使うことで、二つの検証ルールがズレようがない。
// ここは純粋関数のみ — ブラウザ/サーバーどちらでも動く。
import { ITEM_CATEGORIES } from "@/constants/itemCategories";
import { todayJstIso } from "@/utils/formatDate";

export const CSV_MAX_ROWS = 500;
export const MAX_TEXT_LEN = 500;
export const MAX_REMARKS_LEN = 2000;
// 拾得日の下限。テンプレート(xlsx)の入力規則と同じ値に揃えてある。
export const MIN_FOUND_YEAR = 1990;

// テンプレートの列定義。header が正式名、aliases は許容する別表記。
// required=true はファイルに「列が存在すること」が必須という意味
// （拾得日のように、列は必須だが値は空欄可のものもある）。
export const CSV_COLUMNS = [
  { key: "name", header: "名称", aliases: ["品名", "名前"], required: true },
  { key: "category", header: "カテゴリー", aliases: ["カテゴリ"], required: true },
  { key: "foundDate", header: "拾得日", aliases: ["拾得日時", "習得日"], required: true },
  { key: "place", header: "場所", aliases: [], required: false },
  { key: "brand", header: "ブランド名", aliases: ["ブランド"], required: false },
  { key: "color", header: "色", aliases: ["カラー"], required: false },
  { key: "feature", header: "特徴", aliases: [], required: false },
  { key: "rights", header: "権利", aliases: [], required: false },
  { key: "remarks", header: "備考", aliases: [], required: false },
] as const;

export type CsvColumnKey = (typeof CSV_COLUMNS)[number]["key"];

// ヘッダーセル → 列キー。正式名と別表記を正規化比較で照合する。
export function findColumnKey(header: string): CsvColumnKey | null {
  const h = canonKey(header);
  if (!h) return null;
  for (const col of CSV_COLUMNS) {
    if (canonKey(col.header) === h) return col.key;
    if ((col.aliases as readonly string[]).some((a) => canonKey(a) === h)) {
      return col.key;
    }
  }
  return null;
}

// セル値の基本整形: NBSP除去 + 前後空白除去。
export function normalizeCell(v: string): string {
  return v.replace(/\u00A0/g, " ").trim();
}

// 比較用の正規化: NFKC（全角英数→半角など） + 空白全除去 + 小文字化。
function canonKey(s: string): string {
  return s.normalize("NFKC").replace(/[\s　]/g, "").toLowerCase();
}

// ───────── カテゴリー照合 ─────────
// ① 完全一致 → ② 正規化一致 → ③ 別名辞書。どれも外れたら null（人が選ぶ）。
const CATEGORY_ALIASES: Record<string, string> = {
  スマホ: "モバイル機器",
  スマートフォン: "モバイル機器",
  携帯: "モバイル機器",
  携帯電話: "モバイル機器",
  タブレット: "モバイル機器",
  イヤフォン: "イヤホン",
  ヘッドホン: "イヤホン",
  ヘッドフォン: "イヤホン",
  衣類: "衣類・靴下",
  服: "衣類・靴下",
  靴下: "衣類・靴下",
  本: "書籍・書類",
  書籍: "書籍・書類",
  書類: "書籍・書類",
  文房具: "文具",
  日用品: "日用品・雑貨",
  雑貨: "日用品・雑貨",
  飲み物: "飲食物",
  食べ物: "飲食物",
  飲料: "飲食物",
  腕時計: "時計",
  財布: "貴重品",
  現金: "貴重品",
};

export function matchCategory(raw: string): string | null {
  const v = normalizeCell(raw);
  if (!v) return null;
  if ((ITEM_CATEGORIES as readonly string[]).includes(v)) return v;
  const cv = canonKey(v);
  for (const c of ITEM_CATEGORIES) {
    if (canonKey(c) === cv) return c;
  }
  for (const [alias, target] of Object.entries(CATEGORY_ALIASES)) {
    if (canonKey(alias) === cv) return target;
  }
  return null;
}

// ───────── 権利の照合 ─────────
// 空欄は「棄権(false)」がデフォルト。表にない表記は null（エラー → 人が選ぶ）。
const RIGHTS_TRUE = new Set(["有権", "有", "あり", "○", "◯", "o", "true", "1", "yes"]);
const RIGHTS_FALSE = new Set(["", "棄権", "棄", "なし", "無", "×", "x", "false", "0", "no"]);

export function parseRights(raw: string): boolean | null {
  const v = canonKey(normalizeCell(raw));
  if (RIGHTS_TRUE.has(v)) return true;
  if (RIGHTS_FALSE.has(v)) return false;
  return null;
}

// ───────── 拾得日 ─────────
// 許容: YYYY/MM/DD・YYYY-MM-DD（月日は1桁可）、任意で「 HH:MM(:SS)」。
// 日付のみ → JST 正午に固定（タイムゾーン取り違えでも日付が動かない位置）。
// 時刻付き → JSTとして解釈しそのまま保存。
export type FoundDateResult =
  | { ok: true; iso: string }
  | { ok: false; reason: "format" | "invalid" | "future" | "too_old" };

const DATE_RE =
  /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(y: number, mo: number): number {
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

export function parseFoundDate(raw: string, todayJst: string): FoundDateResult {
  const v = normalizeCell(raw).normalize("NFKC");
  const m = DATE_RE.exec(v);
  if (!m) return { ok: false, reason: "format" };
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hh = m[4] !== undefined ? Number(m[4]) : 12;
  const mi = m[5] !== undefined ? Number(m[5]) : 0;
  const ss = m[6] !== undefined ? Number(m[6]) : 0;
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) {
    return { ok: false, reason: "invalid" };
  }
  if (hh > 23 || mi > 59 || ss > 59) return { ok: false, reason: "invalid" };
  if (y < MIN_FOUND_YEAR) return { ok: false, reason: "too_old" };
  const dateStr = `${y}-${pad2(mo)}-${pad2(d)}`;
  // 「未来の日付」はJSTの暦日ベースで判定（当日はOK）。
  if (dateStr > todayJst) return { ok: false, reason: "future" };
  return { ok: true, iso: `${dateStr}T${pad2(hh)}:${pad2(mi)}:${pad2(ss)}+09:00` };
}

export function foundDateErrorMessage(reason: "format" | "invalid" | "future" | "too_old"): string {
  switch (reason) {
    case "format":
      return "拾得日は 2026/03/14 または 2026-03-14 形式で入力してください";
    case "invalid":
      return "拾得日が実在しない日付・時刻です";
    case "future":
      return "拾得日が未来の日付です";
    case "too_old":
      return `拾得日は${MIN_FOUND_YEAR}年以降で入力してください`;
  }
}

// 今日(JST)を YYYY-MM-DD で返す。
export function todayJstStr(): string {
  return todayJstIso();
}

// JST 日時フォーマッタ（モジュールスコープで1回だけ構築）。
const JST_DATETIME_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

// 現在時刻を +09:00 オフセット付きISOで返す（拾得日空欄の自動入力用）。
export function nowJstIso(): string {
  const parts = JST_DATETIME_FMT.formatToParts(new Date());
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "00";
  // 一部エンジンは深夜0時を "24" と返すため補正する。
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}:${get("second")}+09:00`;
}

// ───────── サーバー再検証（APIのワイヤ形式） ─────────
export interface CsvImportRow {
  name: string;
  category: string;
  created_at: string; // "YYYY-MM-DDTHH:MM:SS+09:00"
  place: string;
  brand: string;
  color: string;
  feature: string;
  rights_claim: boolean;
  remarks: string;
}

const ISO_JST_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\+09:00$/;

function isValidFoundDateIso(iso: string, todayJst: string): boolean {
  const m = ISO_JST_RE.exec(iso);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < MIN_FOUND_YEAR || mo < 1 || mo > 12) return false;
  if (d < 1 || d > daysInMonth(y, mo)) return false;
  if (Number(m[4]) > 23 || Number(m[5]) > 59 || Number(m[6]) > 59) return false;
  return `${m[1]}-${m[2]}-${m[3]}` <= todayJst;
}

// 1行ぶんの未知の入力を検証して正規化済み行を返す。クライアントを一切信用しない。
export function validateImportRow(
  input: unknown,
  todayJst: string
): { ok: true; value: CsvImportRow } | { ok: false; message: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, message: "不正な行データです" };
  }
  const r = input as Record<string, unknown>;

  const str = (v: unknown): string => (typeof v === "string" ? normalizeCell(v) : "");

  const name = str(r.name);
  if (!name) return { ok: false, message: "名称が未入力です" };
  if (name.length > MAX_TEXT_LEN) {
    return { ok: false, message: `名称が長すぎます（最大${MAX_TEXT_LEN}文字）` };
  }

  const category = str(r.category);
  if (!(ITEM_CATEGORIES as readonly string[]).includes(category)) {
    return { ok: false, message: "カテゴリーが不正です" };
  }

  const created_at = typeof r.created_at === "string" ? r.created_at : "";
  if (!isValidFoundDateIso(created_at, todayJst)) {
    return { ok: false, message: "拾得日が不正です" };
  }

  if (typeof r.rights_claim !== "boolean") {
    return { ok: false, message: "権利の値が不正です" };
  }

  const place = str(r.place);
  const brand = str(r.brand);
  const color = str(r.color);
  const feature = str(r.feature);
  const remarks = str(r.remarks);
  for (const [label, v] of [
    ["場所", place],
    ["ブランド名", brand],
    ["色", color],
    ["特徴", feature],
  ] as const) {
    if (v.length > MAX_TEXT_LEN) {
      return { ok: false, message: `${label}が長すぎます（最大${MAX_TEXT_LEN}文字）` };
    }
  }
  if (remarks.length > MAX_REMARKS_LEN) {
    return { ok: false, message: `備考が長すぎます（最大${MAX_REMARKS_LEN}文字）` };
  }

  return {
    ok: true,
    value: {
      name,
      category,
      created_at,
      place,
      brand,
      color,
      feature,
      rights_claim: r.rights_claim,
      remarks,
    },
  };
}
