"use client";

import { useEffect } from "react";

// Registers the minimal service worker (/sw.js) on the client. Required for
// Android Chrome to treat the app as installable (→ "Install app", standalone).
// Failure is non-fatal — the app works the same, it just won't be installable.
export default function RegisterSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* registration failed — ignore, the app still works in the browser */
      });
    }
  }, []);
  return null;
}
