"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./index.module.css";
import ReportProfilesModal from "@/components/reportProfiles/ReportProfilesModal";

const NAV_ITEMS = [
  { href: "/", label: "ホーム" },
  { href: "/list", label: "一覧" },
  { href: "/product-report", label: "出力" },
];

function Header() {
  const pathname = usePathname();
  const router = useRouter();
  // Anywhere users aren't authenticated, hide the gear menu so they can't see
  // a logout option for a session they don't have.
  const isUnauthenticated = pathname === "/login";

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname?.startsWith(`${href}/`) === true;
  };

  const [menuOpen, setMenuOpen] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showProfiles, setShowProfiles] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    window.location.href = "/";
  };

  // Close the dropdown when the user clicks outside of it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (!menuRef.current) return;
      if (!menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  // Close on Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showConfirm) setShowConfirm(false);
      else if (menuOpen) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen, showConfirm]);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      // Server-side: revokes refresh_token, clears auth cookies, and sends
      // Clear-Site-Data to wipe cookies + storage.
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Even if the network call fails, fall through to a full reload so the
      // client-side state is cleared and the middleware kicks in.
    }
    // Safety net for browsers that ignore Clear-Site-Data (notably Safari):
    // clear local/session storage in JS too, so no leftover client state
    // (e.g. an unregistered captured photo) survives a logout on shared tablets.
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      /* storage access can throw in rare privacy modes — ignore */
    }
    // Full reload — guarantees no stale client state and the middleware
    // re-evaluates auth (which will redirect unauthenticated users to /login).
    window.location.href = "/login";
  };

  return (
    <>
      <div className={styles.header}>
        <Link
          href="/"
          style={{ textDecoration: "none" }}
          onClick={handleLogoClick}
        >
          <h1 className={styles.logo}>Atta</h1>
        </Link>

        {!isUnauthenticated && (
          <div className={styles.headerRight}>
            {/* Inline nav — tablet/desktop only; phones use the bottom pill NavBar. */}
            <nav className={styles.headerNav} aria-label="メインメニュー">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`${styles.headerNavLink}${
                    isNavActive(item.href) ? ` ${styles.headerNavLinkActive}` : ""
                  }`}
                  aria-current={isNavActive(item.href) ? "page" : undefined}
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className={styles.menuWrapper} ref={menuRef}>
              <button
                type="button"
                className={styles.gearButton}
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                {...(menuOpen ? { "aria-expanded": true } : { "aria-expanded": false })}
                aria-label="メニューを開く"
              >
                <Image src="/gear.svg" alt="" width={32} height={32} />
              </button>

              {menuOpen && (
                <div className={styles.menu} role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => {
                      setMenuOpen(false);
                      setShowConfirm(true);
                    }}
                  >
                    ログアウト
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => {
                      setMenuOpen(false);
                      setShowProfiles(true);
                    }}
                  >
                    出力情報の登録
                  </button>
                  {/* 登録画面（撮影 / 手入力の選択）へのリンク。 */}
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => {
                      setMenuOpen(false);
                      router.push("/register");
                    }}
                  >
                    登録
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => {
                      setMenuOpen(false);
                      router.push("/csv-import");
                    }}
                  >
                    CSVで一括登録
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {showConfirm && (
        <div
          className={styles.modalOverlay}
          onClick={() => !loggingOut && setShowConfirm(false)}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="logout-confirm-title" className={styles.modalTitle}>
              本当にログアウトしますか？
            </h3>
            <div className={styles.modalButtons}>
              <button
                type="button"
                className={styles.modalConfirm}
                onClick={handleLogout}
                disabled={loggingOut}
              >
                {loggingOut ? "ログアウト中..." : "ログアウト"}
              </button>
              <button
                type="button"
                className={styles.modalCancel}
                onClick={() => setShowConfirm(false)}
                disabled={loggingOut}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      <ReportProfilesModal
        open={showProfiles}
        onClose={() => setShowProfiles(false)}
      />
    </>
  );
}

export default Header;
