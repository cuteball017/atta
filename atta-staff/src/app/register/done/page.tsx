"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./done.module.css";
import { useT } from "@/components/i18n/langProvider";

// Post-registration screen. Two deliberate back-navigation behaviors:
//
//   1. Hardware/browser BACK does NOTHING here. The form behind us is already
//      cleared — navigating back to it would only confuse (or tempt a double
//      registration). A same-URL sentinel entry is pushed on mount; when back
//      pops it we immediately re-push, so the screen never changes.
//   2. The two buttons LEAVE BY UNWINDING history (history.go(-n)) instead of
//      pushing, so home ends up at the bottom of the stack — pressing back on
//      home then exits the app instead of walking back through done/camera.
//
// Stack shapes on arrival (the form navigates here with `replace`):
//   camera path: [home, camera, done] + sentinel
//   text path:   [home, done] + sentinel
export default function RegisterDonePage() {
  const router = useRouter();
  const { t } = useT();
  // Default to the camera flow; switch to the manual form when ?mode=text.
  const [mode, setMode] = useState<"camera" | "text">("camera");
  const trapArmed = useRef(false);
  const trapEnabled = useRef(true);
  const leavingRef = useRef(false);

  useEffect(() => {
    try {
      const m = new URLSearchParams(window.location.search).get("mode");
      setMode(m === "text" ? "text" : "camera");
    } catch {
      /* keep the camera default */
    }
  }, []);

  useEffect(() => {
    // Arm the back-trap once (ref guard: StrictMode re-runs effects in dev).
    if (!trapArmed.current) {
      trapArmed.current = true;
      window.history.pushState(null, "", window.location.href);
    }
    const onPop = () => {
      if (trapEnabled.current) {
        // Back landed on the real done entry (same URL, no visual change) —
        // re-push the sentinel so the next back is swallowed too.
        window.history.pushState(null, "", window.location.href);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Unwind `steps` history entries; if we don't land on `target` (stack was
  // shallower than expected, e.g. a direct link to this page), replace to it.
  function leaveDone(steps: number, target: string) {
    if (leavingRef.current) return; // one exit only — ignore extra taps
    leavingRef.current = true;
    trapEnabled.current = false;
    let handled = false;
    const finish = () => {
      if (handled) return;
      handled = true;
      window.removeEventListener("popstate", finish);
      if (window.location.pathname !== target) router.replace(target);
    };
    window.addEventListener("popstate", finish);
    // Fallback: history.go beyond the stack bottom fires no popstate at all.
    window.setTimeout(finish, 400);
    window.history.go(-steps);
  }

  function continueRegistering() {
    // Camera path unwinds onto the original /register/camera entry; the text
    // path has no form entry beneath (it was replaced), so pop the sentinel
    // and let leaveDone's pathname check replace to the form.
    if (mode === "camera") leaveDone(2, "/register/camera");
    else leaveDone(1, "/register/new");
  }

  function goHome() {
    leaveDone(mode === "camera" ? 3 : 2, "/");
  }

  return (
    <div className={styles.page}>
      <div className={styles.check} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4}>
          <path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" />
        </svg>
      </div>
      <h1 className={styles.title}>{t.done.title}</h1>
      <p className={styles.body}>{t.done.body}</p>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          onClick={continueRegistering}
        >
          {t.done.registerMore}
        </button>
        <button type="button" className={styles.secondary} onClick={goHome}>
          {t.done.backHome}
        </button>
      </div>
    </div>
  );
}
