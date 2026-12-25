import { ja } from "./ja";
import { ko } from "./ko";
import { en } from "./en";
import { zh } from "./zh";

export type { Messages } from "./ja";

export type Lang = "ja" | "ko" | "en" | "zh";

export const DEFAULT_LANG: Lang = "ja";

// Order shown in the language selector. "zh" = Simplified Chinese.
export const LANGS: { code: Lang; label: string }[] = [
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "en", label: "English" },
  { code: "zh", label: "中文" },
];

export const dictionaries: Record<Lang, typeof ja> = { ja, ko, en, zh };

export function isLang(value: unknown): value is Lang {
  return value === "ja" || value === "ko" || value === "en" || value === "zh";
}

export function getDict(lang: Lang) {
  return dictionaries[lang] ?? ja;
}

// Japanese category VALUES are what we persist to the DB (the admin app reads
// Japanese). The selector shows translated labels but stores these.
export const CATEGORY_VALUES_JA = ja.register.categoryOptions;
