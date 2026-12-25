// Locale-aware date formatting. The display language (ja/ko/en/zh) maps to a
// BCP-47 locale so the home date chip follows the selected UI language.

import type { Lang } from "@/messages";

export function localeFor(lang: Lang): string {
  switch (lang) {
    case "ko":
      return "ko-KR";
    case "en":
      return "en-US";
    case "zh":
      return "zh-CN";
    default:
      return "ja-JP";
  }
}

/** e.g. ja "2026/06/01(月)" · ko "2026. 06. 01. (월)" · en "Mon, 06/01/2026" */
export function formatDate(
  d: Date = new Date(),
  locale: string = "ja-JP"
): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).format(d);
}
