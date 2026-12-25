"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./index.module.css";
import { useT } from "@/components/i18n/langProvider";

// Routes where the bottom tab bar should not appear: auth screens and the
// whole registration flow (camera/analysis/form/done are full-screen tasks
// with their own bottom actions). This app is registration-only, so there are
// exactly two tabs — 登録 (register) and 設定 (settings). There is no browse/list
// tab.
const HIDDEN_PREFIXES = ["/login", "/auth", "/register"];

export default function NavBar() {
  const pathname = usePathname() ?? "/";
  const { t } = useT();
  const navRef = useRef<HTMLElement>(null);

  // Publish the bar's REAL rendered height (device font scaling, safe areas
  // etc. included) as --nav-actual, so pages can reserve an exact gap above
  // the bar instead of trusting the declared --nav-height estimate.
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const apply = () =>
      document.documentElement.style.setProperty(
        "--nav-actual",
        `${el.offsetHeight}px`
      );
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  });

  if (HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))) {
    return null;
  }

  const isRegister = pathname === "/" || pathname.startsWith("/register");
  const isSettings = pathname.startsWith("/settings");

  return (
    <nav ref={navRef} className={styles.navBar} aria-label="メインナビゲーション">
      {/* Tabs `replace` so switching never stacks history — the current tab
          stays the only entry and Android back exits from a tab root. */}
      <Link
        href="/"
        replace
        className={`${styles.tab} ${isRegister ? styles.active : ""}`}
        aria-current={isRegister ? "page" : undefined}
      >
        <svg
          className={styles.icon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"
          />
          <path strokeLinecap="round" strokeLinejoin="round" d="m3.3 7 8.7 5 8.7-5M12 22V12" />
        </svg>
        <span className={styles.label}>{t.nav.register}</span>
      </Link>

      <Link
        href="/settings"
        replace
        className={`${styles.tab} ${isSettings ? styles.active : ""}`}
        aria-current={isSettings ? "page" : undefined}
      >
        <svg
          className={styles.icon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
          />
        </svg>
        <span className={styles.label}>{t.nav.settings}</span>
      </Link>
    </nav>
  );
}
