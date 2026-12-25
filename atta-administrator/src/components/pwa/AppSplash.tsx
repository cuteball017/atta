"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import styles from "./AppSplash.module.css"

// Brief brand splash shown on initial load / app launch (pink background + logo),
// then fades out. Desktop PWAs don't render the icon splash that Android does,
// so this fills that gap. It's SSR'd (in the first HTML) so it covers the very
// first paint, and only appears on a full load — client-side navigations keep
// the layout mounted, so it won't flash on every page change.
const MIN_SHOW_MS = 650
const FADE_MS = 400

export default function AppSplash() {
  const [hidden, setHidden] = useState(false)
  const [removed, setRemoved] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setHidden(true), MIN_SHOW_MS)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (!hidden) return
    const t = setTimeout(() => {
      setRemoved(true)
      // The launch script paints the root (and thus the desktop scrollbar
      // gutter the overlay can't cover) the splash colour. Restore it now that
      // the splash is gone, so the page background takes over again.
      try {
        document.documentElement.style.backgroundColor = ""
      } catch {
        /* ignore */
      }
    }, FADE_MS)
    return () => clearTimeout(t)
  }, [hidden])

  if (removed) return null

  return (
    <div
      className={`${styles.splash}${hidden ? ` ${styles.hidden}` : ""}`}
      aria-hidden="true"
    >
      <Image
        src="/icon/icon-512.png"
        alt=""
        width={132}
        height={132}
        priority
        unoptimized
        className={styles.logo}
      />
    </div>
  )
}
