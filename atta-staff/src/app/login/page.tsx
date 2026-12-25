"use client";

import { FormEvent, useRef, useState } from "react";
import styles from "./login.module.css";
import { useT } from "@/components/i18n/langProvider";
import LanguageSelect from "@/components/i18n/languageSelect";
import { MFA_ENFORCED } from "@/utils/mfaPolicy";

export default function LoginPage() {
  const { t, lang, setLang } = useT();
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const submittingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setStatus("loading");
    setMessage("");

    const form = new FormData(event.currentTarget);
    const body = {
      email: form.get("email"),
      password: form.get("password"),
    };

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        setStatus("error");
        setMessage(t.login.errorInvalid);
        submittingRef.current = false;
        return;
      }

      // Carry the "remember this device" preference to the MFA step, which is
      // where it actually takes effect (after a successful aal2 verification).
      try {
        sessionStorage.setItem("rememberDevice", remember ? "1" : "0");
      } catch {
        /* sessionStorage may be unavailable; verify screen defaults apply */
      }

      // Full reload so middleware re-evaluates auth state (and routes to MFA).
      // `replace` keeps the login page out of history — back on home must
      // exit the app, not return to the login form.
      window.location.replace("/");
    } catch {
      setStatus("error");
      setMessage(t.login.errorGeneric);
      submittingRef.current = false;
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.langRow}>
        <LanguageSelect value={lang} onChange={setLang} ariaLabel="言語" />
      </div>
      <div className={styles.brand}>
        <div className={styles.logo} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"
            />
            <path strokeLinecap="round" strokeLinejoin="round" d="m3.3 7 8.7 5 8.7-5M12 22V12" />
          </svg>
        </div>
        <h1 className={styles.title}>{t.app.name}</h1>
        <p className={styles.subtitle}>{t.app.tagline}</p>
      </div>

      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="email">
            {t.login.emailLabel}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className={styles.input}
            placeholder={t.login.emailPlaceholder}
            disabled={status === "loading"}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="password">
            {t.login.passwordLabel}
          </label>
          <div className={styles.passwordWrap}>
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              className={styles.input}
              placeholder={t.login.passwordPlaceholder}
              disabled={status === "loading"}
            />
            <button
              type="button"
              className={styles.reveal}
              onClick={() => setShowPassword((v) => !v)}
              disabled={status === "loading"}
              aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}
            >
              {showPassword ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.5 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68M6.6 6.6A13.5 13.5 0 0 0 2 11s3.5 7 10 7a9.1 9.1 0 0 0 5.4-1.6"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M14.12 14.12A3 3 0 1 1 9.88 9.88"
                  />
                  <path strokeLinecap="round" d="m2 2 20 20" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"
                  />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <label className={styles.remember}>
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            disabled={status === "loading"}
          />
          <span>{t.login.rememberDevice}</span>
        </label>

        <button
          type="submit"
          className={styles.submit}
          disabled={status === "loading"}
        >
          {status === "loading" ? t.common.submitting : t.login.submit}
        </button>

        {message && <p className={styles.error}>{message}</p>}
      </form>

      <div className={styles.notice}>
        <div className={styles.noticeIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"
            />
            <path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4" />
          </svg>
        </div>
        <div className={styles.noticeBody}>
          <p className={styles.noticeTitle}>{t.login.issuedByAdmin}</p>
          {/* Shown only while MFA is enforced (mfaPolicy.ts). */}
          {MFA_ENFORCED && (
            <p className={styles.noticeText}>{t.login.mfaRequiredNote}</p>
          )}
          <span className={styles.noticeLink}>{t.login.contactAdmin}</span>
        </div>
      </div>
    </div>
  );
}
