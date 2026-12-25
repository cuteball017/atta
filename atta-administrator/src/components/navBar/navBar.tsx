"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import styles from "./index.module.css"
import { useNavBarVisibility } from "./NavBarContext"

const SWIPE_THRESHOLD = 28
const TAP_MAX_MOVE = 6

function NavBar() {
  const [isMobile, setIsMobile] = useState(false)
  const pathname = usePathname()
  const { hidden } = useNavBarVisibility()

  // Per-pathname default: main pages and the register choice page start full;
  // every other page starts in peek so it stays out of the way.
  const defaultState = (p: string | null): "full" | "peek" =>
    p === "/" || p === "/list" || p === "/register" ? "full" : "peek"
  const [navState, setNavState] = useState<"full" | "peek">(() => defaultState(pathname))

  // When the route changes, snap to that route's default state.
  useEffect(() => {
    setNavState(defaultState(pathname))
  }, [pathname])

  useEffect(() => {
    const checkScreenSize = () => setIsMobile(window.innerWidth < 768)
    checkScreenSize()
    window.addEventListener("resize", checkScreenSize)
    return () => window.removeEventListener("resize", checkScreenSize)
  }, [])

  const iconSize = isMobile ? 30 : 24

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/"
    return pathname === href || pathname?.startsWith(`${href}/`)
  }
  const linkClass = (href: string) =>
    `${styles.navLink}${isActive(href) ? ` ${styles.navLinkActive}` : ""}`

  // Touch tracking — only active on mobile.
  const touchStartY = useRef<number | null>(null)
  const touchMaxDelta = useRef(0)
  const startedInPeek = useRef(false)

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (!isMobile) return
    touchStartY.current = e.touches[0].clientY
    touchMaxDelta.current = 0
    startedInPeek.current = navState === "peek"
  }, [isMobile, navState])

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!isMobile || touchStartY.current === null) return
    const dy = e.touches[0].clientY - touchStartY.current
    if (Math.abs(dy) > Math.abs(touchMaxDelta.current)) {
      touchMaxDelta.current = dy
    }
  }, [isMobile])

  const onTouchEnd = useCallback(() => {
    if (!isMobile || touchStartY.current === null) return
    const dy = touchMaxDelta.current
    // Tap (very small movement) on a peeking bar → expand to full.
    if (Math.abs(dy) < TAP_MAX_MOVE && startedInPeek.current) {
      setNavState("full")
    } else if (dy <= -SWIPE_THRESHOLD) {
      setNavState("full") // swiped up
    } else if (dy >= SWIPE_THRESHOLD) {
      setNavState("peek") // swiped down
    }
    touchStartY.current = null
    touchMaxDelta.current = 0
  }, [isMobile])

  // Block any link navigation if the bar is still in peek state — first tap
  // should always just expand it.
  const onLinkClickCapture = (e: React.MouseEvent) => {
    if (isMobile && navState === "peek") {
      e.preventDefault()
      e.stopPropagation()
      setNavState("full")
    }
  }

  // Never render the NavBar in unauthenticated contexts. The middleware
  // redirects unauthenticated users to /login, so /login + /auth/* are the
  // only places an anonymous visitor can land.
  const isUnauthenticatedPath =
    pathname === "/login" || pathname?.startsWith("/auth/") === true
  if (isUnauthenticatedPath || hidden) return null

  const stateClass = isMobile
    ? navState === "peek"
      ? styles.navBarPeek
      : styles.navBarFull
    : ""

  return (
    <div
      className={`${styles.navBar} ${stateClass}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <span className={styles.peekHandle} aria-hidden="true" />
      <ul className={styles.navList} onClickCapture={onLinkClickCapture}>
        <li className={styles.navItem}>
          <Link href="/" className={linkClass("/")} aria-current={isActive("/") ? "page" : undefined}>
            <Image src="/home.svg" alt="home" width={iconSize} height={iconSize} unoptimized priority />
            <span className={styles.activeBar} aria-hidden="true" />
            <span className={styles.navText}>ホーム</span>
          </Link>
        </li>
        <li className={styles.navItem}>
          <Link href="/list" className={linkClass("/list")} aria-current={isActive("/list") ? "page" : undefined}>
            <Image src="/list-view.svg" alt="list" width={iconSize} height={iconSize} unoptimized priority />
            <span className={styles.activeBar} aria-hidden="true" />
            <span className={styles.navText}>一覧</span>
          </Link>
        </li>
        <li className={styles.navItem}>
          <Link href="/product-report" className={linkClass("/product-report")} aria-current={isActive("/product-report") ? "page" : undefined}>
            <Image src="/list.svg" alt="report" width={iconSize} height={iconSize} unoptimized priority />
            <span className={styles.activeBar} aria-hidden="true" />
            <span className={styles.navText}>出力</span>
          </Link>
        </li>
      </ul>
    </div>
  )
}

export default NavBar
