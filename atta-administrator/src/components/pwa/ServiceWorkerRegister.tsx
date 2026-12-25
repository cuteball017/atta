"use client"

import { useEffect } from "react"

// Registers the PWA service worker (/sw.js) in PRODUCTION ONLY. Required for
// Chrome/Android to treat the app as installable. iOS "Add to Home Screen"
// works via the apple-* meta tags even without this.
//
// In development we must NOT register it: Next.js dev serves un-hashed chunks
// (webpack.js, app/page.js, …) under /_next/static/, so the cache-first worker
// would serve stale chunks after a rebuild and crash with
// "Cannot read properties of undefined (reading 'call')". So in dev we instead
// actively tear down any worker + caches left over from a prior prod build.
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return
    if (!("serviceWorker" in navigator)) return

    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((reg) => reg.unregister()))
      if (typeof caches !== "undefined") {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)))
      }
      return
    }

    const register = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .catch((err) => console.error("Service worker registration failed:", err))
    }

    if (document.readyState === "complete") register()
    else {
      window.addEventListener("load", register)
      return () => window.removeEventListener("load", register)
    }
  }, [])

  return null
}
