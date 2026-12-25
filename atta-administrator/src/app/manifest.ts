import type { MetadataRoute } from "next"

// PWA manifest. Next.js App Router serves this at /manifest.webmanifest and
// auto-injects <link rel="manifest">. Installable on Android/Chrome; iOS uses
// the apple-* meta tags in layout.tsx (see appleWebApp there).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ATTA 落とし物管理",
    short_name: "ATTA",
    description: "施設の落とし物（拾得物）を登録・検索・返却管理するアプリ",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f85f73",
    theme_color: "#f7f7f7",
    lang: "ja",
    icons: [
      {
        src: "/icon/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  }
}
