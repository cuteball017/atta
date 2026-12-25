"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./enroll.module.css";
import { useT } from "@/components/i18n/langProvider";
import LanguageSelect from "@/components/i18n/languageSelect";
import OtpInput from "@/components/otpInput/otpInput";

interface EnrollData {
  factorId: string;
  qrSvg: string;
  secret: string;
  uri: string;
}

export default function MfaEnrollPage() {
  const { t, lang, setLang } = useT();
  const [data, setData] = useState<EnrollData | null>(null);
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<"loading" | "idle" | "verifying" | "error">(
    "loading"
  );
  const [message, setMessage] = useState("");
  // True when opened from Settings ("認証アプリを再設定する") — i.e. the user is
  // already signed in and resetting their own authenticator, vs. the forced
  // first-time setup right after login.
  const [fromSettings, setFromSettings] = useState(false);
  // Synchronous lock against double-submit (button click + auto onComplete).
  const verifyingRef = useRef(false);

  useEffect(() => {
    try {
      setFromSettings(
        new URLSearchParams(window.location.search).get("from") === "settings"
      );
    } catch {
      /* default false */
    }
  }, []);

  // Start enrollment on mount. Re-enrollment is blocked server-side (409): this
  // only proceeds for first-time setup (no existing verified factor). Resetting
  // 2FA is an administrator operation.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/mfa/enroll", {
          method: "POST",
          credentials: "same-origin",
        });
        // Already enrolled → bounce out; middleware routes appropriately
        // (verify if aal1, home if aal2).
        if (res.status === 409) {
          window.location.replace("/");
          return;
        }
        if (!res.ok) throw new Error("enroll failed");
        const json = (await res.json()) as EnrollData;
        if (active) {
          setData(json);
          setStatus("idle");
        }
      } catch {
        if (active) {
          setStatus("error");
          setMessage(t.mfa.enrollError);
        }
      }
    })();
    return () => {
      active = false;
    };
    // Enroll exactly once on mount — must NOT re-run when the language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Back": when resetting from Settings the user is already authenticated, so
  // just return there. During forced first-time setup there's nowhere useful to
  // go while signed in at aal1, so sign out for a clean exit.
  async function goBack() {
    if (fromSettings) {
      window.location.replace("/settings");
      return;
    }
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      /* redirect regardless */
    }
    window.location.replace("/login");
  }

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("rememberDevice");
      if (saved !== null) setRemember(saved === "1");
    } catch {
      /* ignore */
    }
  }, []);

  async function copySecret() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be blocked; user can read the key manually */
    }
  }

  async function activate(submitCode: string) {
    if (!data || verifyingRef.current) return;
    verifyingRef.current = true;
    setStatus("verifying");
    setMessage("");
    try {
      const res = await fetch("/api/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          factorId: data.factorId,
          code: submitCode,
          remember,
        }),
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
      window.location.replace(fromSettings ? "/settings" : "/");
    } catch {
      setStatus("error");
      setMessage(t.mfa.errorGeneric);
      verifyingRef.current = false;
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.topRow}>
        <button
          type="button"
          onClick={goBack}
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
        <h1 className={styles.title}>{t.mfa.enrollTitle}</h1>
        <p className={styles.subtitle}>{t.mfa.enrollSubtitle}</p>
      </div>

      {status === "loading" && (
        <p className={styles.loading}>{t.mfa.enrollGenerating}</p>
      )}

      {data && (
        <>
          <div className={styles.qr}>
            {/* Supabase returns the QR as an SVG data URI (sometimes as raw
                SVG markup). Render both safely via <img>. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                data.qrSvg.trim().startsWith("<")
                  ? `data:image/svg+xml;utf8,${encodeURIComponent(data.qrSvg)}`
                  : data.qrSvg
              }
              alt="認証用QRコード"
            />
          </div>

          <a className={styles.openApp} href={data.uri}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <rect x="3" y="3" width="18" height="18" rx="4" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h8M12 8v8" />
            </svg>
            {t.mfa.enrollOpenApp}
          </a>

          <div className={styles.secretBlock}>
            <span className={styles.secretLabel}>{t.mfa.enrollSecretLabel}</span>
            <div className={styles.secretRow}>
              <code className={styles.secret}>{data.secret}</code>
              <button className={styles.copyBtn} onClick={copySecret} type="button">
                {copied ? t.common.copied : t.common.copy}
              </button>
            </div>
            <p className={styles.hint}>{t.mfa.enrollScanHint}</p>
          </div>

          <div className={styles.confirm}>
            <span className={styles.confirmLabel}>{t.mfa.enrollConfirmLabel}</span>
            <OtpInput
              value={code}
              onChange={setCode}
              disabled={status === "verifying"}
              onComplete={(c) => activate(c)}
            />
          </div>

          <label className={styles.remember}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              disabled={status === "verifying"}
            />
            <span>{t.mfa.rememberDevice}</span>
          </label>

          <button
            type="button"
            className={styles.submit}
            disabled={status === "verifying" || code.length < 6}
            onClick={() => activate(code)}
          >
            {status === "verifying" ? t.mfa.verifying : t.mfa.enrollActivate}
          </button>
        </>
      )}

      {message && <p className={styles.error}>{message}</p>}
    </div>
  );
}
