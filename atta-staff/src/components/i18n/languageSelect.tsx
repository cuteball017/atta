"use client";

import { LANGS, type Lang } from "@/messages";
import styles from "./languageSelect.module.css";

// Square select box for choosing the display language. Presentational — the
// caller wires `value`/`onChange` to whichever scope (main context or auth).
export default function LanguageSelect({
  value,
  onChange,
  ariaLabel = "Language",
}: {
  value: Lang;
  onChange: (lang: Lang) => void;
  ariaLabel?: string;
}) {
  return (
    <div className={styles.wrap}>
      <select
        className={styles.select}
        value={value}
        onChange={(e) => onChange(e.target.value as Lang)}
        aria-label={ariaLabel}
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
      <svg
        className={styles.chevron}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}
