"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import styles from "./reauth.module.css";

// セッション切れ（401）時の「その場で再ログイン」機構。
//
// 書き込み系の API 呼び出しは authFetch() を通す。401 が返ったら、ページを離れず
// にパスワードだけを求めるモーダルを出し、成功したら元の要求を 1 回だけ再送する。
// 入力中のフォーム・署名などはそのまま残る（ページ遷移しないため）。
//
// 安全装置：
//  - メールは前回ログイン時に localStorage に残したものを固定表示（変更不可）。
//    別の人が使いたい場合は「別のアカウントでログイン」で通常のログイン画面へ
//    送り、進行中の操作は引き継がない。
//  - 前回のメールが分からない場合だけ入力欄を出し、ログイン結果のメールが
//    保存済みのものと食い違えば再送を中止する。
//  - 再送は 1 回のみ。再ログイン後も 401 なら通常のログイン画面へ。
//  - 同時に複数の 401 が起きてもモーダルは 1 つ。全員が同じ結果を受け取る。

export const LAST_EMAIL_KEY = "atta-last-email";

export class ReauthCancelledError extends Error {
  constructor() {
    super("reauth-cancelled");
    this.name = "ReauthCancelledError";
  }
}
export const isReauthCancelled = (e: unknown): e is ReauthCancelledError =>
  e instanceof ReauthCancelledError;

// 保存・比較は正規化した形（前後の空白除去＋小文字）で行う。ログイン時に
// 空白が混じっていても、再ログイン時の「アカウントが変わった」誤判定を防ぐ。
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function rememberLoginEmail(email: string) {
  try {
    localStorage.setItem(LAST_EMAIL_KEY, normalizeEmail(email));
  } catch {
    /* private mode etc. — no-op */
  }
}
function readLoginEmail(): string {
  try {
    return localStorage.getItem(LAST_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

type Ctx = {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

const ReauthContext = createContext<Ctx | null>(null);

export function ReauthProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [emailEditable, setEmailEditable] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const openRef = useRef(false);
  const waitersRef = useRef<Array<(ok: boolean) => void>>([]);
  const passwordRef = useRef<HTMLInputElement>(null);
  const pathname = usePathname();
  const prevPathRef = useRef(pathname);

  const finish = useCallback((ok: boolean) => {
    const waiters = waitersRef.current;
    waitersRef.current = [];
    openRef.current = false;
    setOpen(false);
    setPassword("");
    setError("");
    setSubmitting(false);
    waiters.forEach((w) => w(ok));
  }, []);

  const requestReauth = useCallback((): Promise<boolean> => {
    return new Promise((resolve) => {
      waitersRef.current.push(resolve);
      if (openRef.current) return; // 既に表示中 → 同じモーダルの結果を待つ
      openRef.current = true;
      const stored = readLoginEmail();
      setEmail(stored);
      setEmailEditable(!stored);
      setPassword("");
      setError("");
      setOpen(true);
    });
  }, []);

  // 表示時にパスワード欄へフォーカス
  useEffect(() => {
    if (open) passwordRef.current?.focus();
  }, [open]);

  // モーダルを出したまま別ページへ移動したら、待機中の要求は取り消して閉じる。
  // （画面を離れた後に再ログインで元画面の書き込みが裏で完了する、という
  //   利用者の認識とずれる動きを避ける。次の書き込み操作で改めて出る。）
  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (openRef.current) finish(false);
    }
  }, [pathname, finish]);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const res = await fetch(input, init);
      if (res.status !== 401) return res;

      const ok = await requestReauth();
      if (!ok) throw new ReauthCancelledError();

      const retry = await fetch(input, init);
      if (retry.status === 401) {
        // 再ログインしても 401 → この場では解決できないので通常のログイン画面へ
        window.location.href = "/login";
        throw new ReauthCancelledError();
      }
      return retry;
    },
    [requestReauth]
  );

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    const em = email.trim();
    if (!em) {
      setError("メールアドレスを入力してください。");
      return;
    }
    if (!password) {
      setError("パスワードを入力してください。");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: em, password }),
      });
      if (!res.ok) {
        setError("認証に失敗しました。パスワードをご確認ください。");
        return;
      }
      // 保存済みメールと違うアカウントでログインされた場合は、前の人の操作を
      // 引き継がない（メール欄が編集可能だったときのみ起こり得る）
      const stored = readLoginEmail();
      if (stored && normalizeEmail(stored) !== normalizeEmail(em)) {
        finish(false);
        alert("アカウントが変わったため、進行中の操作を中止しました。");
        window.location.href = "/";
        return;
      }
      rememberLoginEmail(em);
      finish(true);
    } catch {
      setError("通信エラーが発生しました。もう一度お試しください。");
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = () => finish(false);
  const switchAccount = () => {
    finish(false);
    window.location.href = "/login";
  };

  return (
    <ReauthContext.Provider value={{ authFetch }}>
      {children}
      {open && (
        <div className={styles.overlay} role="presentation">
          <div
            className={styles.card}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reauth-title"
            aria-describedby="reauth-desc"
          >
            <div className={styles.iconWrap} aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            </div>
            <h2 id="reauth-title" className={styles.title}>
              セッションの有効期限が切れました
            </h2>
            <p id="reauth-desc" className={styles.desc}>
              安全のため、もう一度パスワードを入力してください。
              <br />
              入力中の内容はそのまま引き継がれます。
            </p>

            <form onSubmit={submit} className={styles.form} noValidate>
              <div className={styles.field}>
                <span className={styles.label}>メールアドレス</span>
                {emailEditable ? (
                  <input
                    type="email"
                    name="email"
                    autoComplete="username"
                    className={styles.input}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="example@email.com"
                    disabled={submitting}
                  />
                ) : (
                  <>
                    <span className={styles.emailFixed}>{email}</span>
                    {/* パスワードマネージャーがアカウントを照合できるよう隠し欄を置く */}
                    <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
                  </>
                )}
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="reauth-password">
                  パスワード
                </label>
                <input
                  id="reauth-password"
                  ref={passwordRef}
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  className={styles.input}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                />
              </div>
              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className={styles.primary} disabled={submitting}>
                {submitting ? "確認中..." : "ログインして続行"}
              </button>
            </form>

            <div className={styles.links}>
              <button type="button" className={styles.linkBtn} onClick={cancel} disabled={submitting}>
                キャンセル
              </button>
              <button type="button" className={styles.linkBtn} onClick={switchAccount} disabled={submitting}>
                別のアカウントでログイン
              </button>
            </div>
          </div>
        </div>
      )}
    </ReauthContext.Provider>
  );
}

export function useReauth(): Ctx {
  const ctx = useContext(ReauthContext);
  if (!ctx) {
    // Provider の外（想定外）では素の fetch にフォールバック
    return { authFetch: (input, init) => fetch(input, init) };
  }
  return ctx;
}
