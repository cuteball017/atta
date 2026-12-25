"use client";

import Link from "next/link";
import styles from "./index.module.css";
import { useT } from "@/components/i18n/langProvider";
import LanguageSelect from "@/components/i18n/languageSelect";
import TodayDate from "@/components/todayDate/todayDate";
import ResetDraft from "@/components/resetDraft/resetDraft";

// Home (main) screen content, rendered on the client so it reacts to the
// main-app language selector. `name` comes from the server (the signed-in user).
export default function HomeView({ name }: { name: string }) {
  const { t, lang, setLang } = useT();

  return (
    <div className={styles.page}>
      {/* Wipe any abandoned in-progress registration when landing on home. */}
      <ResetDraft />

      <div className={styles.appBar}>
        <span className={styles.brand} aria-label="Atta">
          Atta
        </span>
        <LanguageSelect value={lang} onChange={setLang} ariaLabel="言語" />
      </div>

      <header className={styles.header}>
        <p className={styles.greeting}>{t.home.greeting(name)}</p>
        <h1 className={styles.heading}>{t.home.heading}</h1>
      </header>

      <div className={styles.dateChip}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
        </svg>
        <TodayDate />
      </div>

      <Link href="/register/camera" className={styles.photoCard}>
        <div className={styles.photoIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 8a2 2 0 0 1 2-2h1.5l1-1.5a1 1 0 0 1 .8-.5h7.4a1 1 0 0 1 .8.5l1 1.5H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"
            />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </div>
        <div className={styles.photoText}>
          <span className={styles.photoTitle}>{t.home.photoCardTitle}</span>
          <span className={styles.photoBody}>{t.home.photoCardBody}</span>
        </div>
      </Link>

      <Link href="/register/new" className={styles.manualCard}>
        <div className={styles.manualIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"
            />
          </svg>
        </div>
        <div className={styles.manualText}>
          <span className={styles.manualTitle}>{t.home.manualCardTitle}</span>
          <span className={styles.manualBody}>{t.home.manualCardBody}</span>
        </div>
        <svg
          className={styles.chevron}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
        </svg>
      </Link>

      <section className={styles.howto}>
        <h2 className={styles.howtoTitle}>{t.home.howtoTitle}</h2>
        <ol className={styles.steps}>
          <li className={styles.step}>
            <span className={styles.stepNo}>1</span>
            <div>
              <span className={styles.stepTitle}>{t.home.step1Title}</span>
              <span className={styles.stepBody}>{t.home.step1Body}</span>
            </div>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNo}>2</span>
            <div>
              <span className={styles.stepTitle}>{t.home.step2Title}</span>
              <span className={styles.stepBody}>{t.home.step2Body}</span>
            </div>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNo}>3</span>
            <div>
              <span className={styles.stepTitle}>{t.home.step3Title}</span>
              <span className={styles.stepBody}>{t.home.step3Body}</span>
            </div>
          </li>
        </ol>
      </section>

      {/* Filler/notice box — shown only when the viewport is tall enough to
          leave the centered group looking sparse (see CSS min-height query). */}
      <div className={styles.notice}>
        <div className={styles.noticeIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <circle cx="12" cy="12" r="9" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 11v5M12 8h.01" />
          </svg>
        </div>
        <div>
          <p className={styles.noticeTitle}>{t.home.noticeTitle}</p>
          <p className={styles.noticeText}>{t.home.noticeBody}</p>
        </div>
      </div>
    </div>
  );
}
