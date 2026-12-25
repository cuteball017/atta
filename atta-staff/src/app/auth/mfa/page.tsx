"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./mfa.module.css";
import { useT } from "@/components/i18n/langProvider";
import LanguageSelect from "@/components/i18n/languageSelect";
import OtpInput from "@/components/otpInput/otpInput";
import { createClient } from "@/utils/supabase/client";

function secondsUntilNextStep(): number {
  return 30 - (Math.floor(Date.now() / 1000) % 30);
}

export default function MfaVerifyPage() {
  const { t, lang, setLang } = useT();
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [status, setStatus] = useState<"checking" | "idle" | "loading" | "error">(
    "checking"
  );
  const [message, setMessage] = useState("");
  const [countdown, setCountdown] = useState(30);
  // Synchronous lock against double-submit (button click + auto onComplete).
  const verifyingRef = useRef(false);

  // If the user has no verified TOTP factor yet, send them to enrollment.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.mfa.listFactors();
        if (!active) return;
        if (!data?.totp?.length) {
          window.location.replace("/auth/mfa/enroll");
          return;
        }
        setStatus("idle");
      } catch {
        if (active) setStatus("idle");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Restore the "remember device" preference chosen on the login screen.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("rememberDevice");
      if (saved !== null) setRemember(saved === "1");
    } catch {
      /* ignore */
    }
  }, []);

  // Cosmetic TOTP refresh countdown.
  useEffect(() => {
    setCountdown(secondsUntilNextStep());
    const id = setInterval(() => setCountdown(secondsUntilNextStep()), 1000);
    return () => clearInterval(id);
  }, []);

  async function verify(submitCode: string) {
    if (verifyingRef.current) return;
    verifyingRef.current = true;
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ code: submitCode, remember }),
      });
      if (!res.ok) {
        setStatus("error");
        setMessage(
          res.status === 401 ? t.mfa.errorInvalidCode : t.mfa.errorGeneric
        );
        setCode("");
        verifyingRef.current = false;
        return;
      }
      try {
        sessionStorage.removeItem("rememberDevice");
      } catch {
        /* ignore */
      }
      // `replace`: back on home must exit the app, not revisit the MFA gate.
      window.location.replace("/");
    } catch {
      setStatus("error");
      setMessage(t.mfa.errorGeneric);
      verifyingRef.current = false;
    }
  }

  // While signed in at aal1, the MFA gate would just bounce /login back here,
  // so "back" must actually sign out to give a clean exit.
  async function exitToLogin() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      /* fall through to redirect regardless */
    }
    window.location.replace("/login");
  }

  const mm = String(Math.floor(countdown / 60)).padStart(2, "0");
  const ss = String(countdown % 60).padStart(2, "0");

  return (
    <div className={styles.page}>
      <div className={styles.topRow}>
        <button
          type="button"
          onClick={exitToLogin}
          className={styles.back}
          aria-label={t.common.back}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <LanguageSelect value={lang} onChange={setLang} ariaLabel="言語" />
      </div>

      <div className={styles.hero}>
        <div className={styles.shield} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"
            />
            <path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4" />
          </svg>
        </div>
        <h1 className={styles.title}>{t.mfa.verifyTitle}</h1>
        <p className={styles.subtitle}>{t.mfa.verifySubtitle}</p>
      </div>

      <OtpInput
        value={code}
        onChange={setCode}
        disabled={status === "loading" || status === "checking"}
        autoFocus
        onComplete={(c) => verify(c)}
      />

      <p className={styles.countdown}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
        </svg>
        {t.mfa.codeRenews(`${mm}:${ss}`)}
      </p>

      <label className={styles.remember}>
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          disabled={status === "loading"}
        />
        <span>{t.mfa.rememberDevice}</span>
      </label>

      <button
        type="button"
        className={styles.submit}
        disabled={status === "loading" || status === "checking" || code.length < 6}
        onClick={() => verify(code)}
      >
        {status === "loading" ? t.mfa.verifying : t.mfa.verify}
      </button>

      {message && <p className={styles.error}>{message}</p>}

      <div className={styles.help}>
        <div className={styles.helpIcon} aria-hidden="true">✦</div>
        <div className={styles.helpBody}>
          <p className={styles.helpTitle}>{t.mfa.verifyHelpTitle}</p>
          <p className={styles.helpText}>{t.mfa.verifyHelpBody}</p>
        </div>
      </div>
    </div>
  );
}
