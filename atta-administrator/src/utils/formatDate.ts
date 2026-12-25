// Shared JST short-date formatter → "2026.07.13". The Intl.DateTimeFormat is
// built ONCE at module scope and reused for every row, instead of per item on
// each render.
const SHORT_DATE_FMT = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Tokyo",
});

// Shared JST calendar-date formatter → "YYYY-MM-DD" (en-CA locale emits ISO
// order). Built once; the format() call itself stays per-invocation so the
// value is always "today", never frozen at module load.
const JST_YMD_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Today's date in Japan time as "YYYY-MM-DD" (calendar pickers, CSV import).
export function todayJstIso(): string {
  return JST_YMD_FMT.format(new Date());
}

// Format an ISO/date string as "YYYY.MM.DD" in JST. Returns "" for invalid input.
export function formatShortDateJst(source: string | null | undefined): string {
  if (!source) return "";
  const d = new Date(source);
  if (isNaN(d.getTime())) return "";
  const parts = SHORT_DATE_FMT.formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}.${m}.${day}`;
}
