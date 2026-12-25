"use client";

import { useRef, useState } from "react";
import styles from "./settings.module.css";
import { useT } from "@/components/i18n/langProvider";

export default function SettingsView({ email }: { email: string }) {
  const { t } = useT();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const loggingOutRef = useRef(false);

  async function logout() {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setLoggingOut(true);
    setError("");
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error("logout failed");
      window.location.replace("/login");
    } catch {
      setError(t.settings.logoutError);
      setLoggingOut(false);
      loggingOutRef.current = false;
    }
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t.settings.title}</h1>

      <section className={styles.section}>
        <span className={styles.sectionLabel}>{t.settings.accountSection}</span>
        <div className={styles.card}>
          <div className={styles.account}>
            <div className={styles.avatar} aria-hidden="true">
              {email ? email.charAt(0).toUpperCase() : "·"}
            </div>
            <p className={styles.accountText}>{t.settings.signedInAs(email)}</p>
          </div>
        </div>
      </section>

      {/* Re-enrollment is intentionally NOT self-service. Resetting 2FA (e.g.
          after losing the authenticator) is an administrator operation. */}
      <p className={styles.note}>{t.settings.mfaAdminNote}</p>

      {error && <p className={styles.error}>{error}</p>}

      <button
        type="button"
        className={styles.logout}
        onClick={logout}
        disabled={loggingOut}
      >
        {loggingOut ? t.settings.loggingOut : t.settings.logout}
      </button>
    </div>
  );
}
