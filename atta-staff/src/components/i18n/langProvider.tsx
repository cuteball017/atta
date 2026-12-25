"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  dictionaries,
  DEFAULT_LANG,
  isLang,
  type Lang,
  type Messages,
} from "@/messages";

const KEY = "atta-staff:lang";

interface LangContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Messages;
}

const LangContext = createContext<LangContextValue | null>(null);

// SINGLE app-wide language scope shared by login, MFA and the main app. Backed
// by sessionStorage so the choice carries across full page reloads within the
// session (login → MFA → home), and resets to Japanese when the tab/app is
// closed and re-opened (a new session).
export function LangProvider({ children }: { children: ReactNode }) {
  // Start from the default for SSR; sync from sessionStorage after mount.
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(KEY);
      if (isLang(saved)) setLangState(saved);
    } catch {
      /* sessionStorage unavailable → keep default */
    }
  }, []);

  // Reflect the active language on <html lang> so per-language CSS (`:lang(...)`,
  // the Japanese/Chinese font rules) applies, and assistive tech reads correctly.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  function setLang(next: Lang) {
    setLangState(next);
    try {
      sessionStorage.setItem(KEY, next);
    } catch {
      /* ignore */
    }
  }

  return (
    <LangContext.Provider value={{ lang, setLang, t: dictionaries[lang] }}>
      {children}
    </LangContext.Provider>
  );
}

export function useT(): LangContextValue {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useT must be used within <LangProvider>");
  return ctx;
}
