import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_JP } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import Header from "@/components/header/header";
import NavBar from "@/components/navBar/navBar";
import { NavBarProvider } from "@/components/navBar/NavBarContext";
import ServiceWorkerRegister from "@/components/pwa/ServiceWorkerRegister";
import AppSplash from "@/components/pwa/AppSplash";
import { ReauthProvider } from "@/components/auth/ReauthProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Noto Sans JP — proper Japanese font with full weight range (400/500/700).
// Inter is Latin-only, so without this Japanese characters fall back to system
// fonts (Hiragino, Yu Gothic, etc.) whose bold weights render inconsistently.
// `preload: false` avoids blocking the initial paint on the multi-MB font file;
// `display: swap` shows a fallback first then swaps in Noto Sans JP once loaded.
const notoSansJp = Noto_Sans_JP({
  weight: ["400", "500", "700"],
  variable: "--font-noto-jp",
  display: "swap",
  preload: false,
});

// All pages depend on per-request session cookies (validated in middleware),
// so static prerendering would produce inconsistent results.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ATTA 落とし物管理",
  description: "施設の落とし物（拾得物）を登録・検索・返却管理するアプリ",
  applicationName: "ATTA",
  icons: {
    icon: [{ url: "/icon/icon-512.png", sizes: "512x512", type: "image/png" }],
    apple: [{ url: "/icon/apple-touch-icon.png" }],
  },
  // iOS: open full-screen (no Safari chrome) when added to the Home Screen.
  appleWebApp: {
    capable: true,
    title: "ATTA",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f7f7",
};

export default async function RootLayout(
  {
    children,
  }: Readonly<{
    children: React.ReactNode;
  }>
) {
  // Per-request CSP nonce set by middleware. In prod the CSP drops
  // 'unsafe-inline' for scripts, so our inline scripts below (and Next's own)
  // must carry this nonce to run. In dev it's harmless (CSP keeps unsafe-inline).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // suppressHydrationWarning: 下のスプラッシュ用インラインスクリプトが
    // ハイドレーション前に <html> へ class（atta-splash-show）と style
    // （background-color）を付けるため、サーバー HTML と必ずずれる。
    // この要素の属性比較だけを抑制する（子要素は通常どおり検査される）。
    <html lang="ja" suppressHydrationWarning>
      <body className={`${inter.variable} ${notoSansJp.variable}`}>
        {/* Runs before paint: show the launch splash only once per app session
            (sessionStorage). Reloads / logo clicks (window.location) within the
            same session won't re-trigger it; closing & reopening the app does. */}
        <script
          nonce={nonce}
          // The browser hides nonce values in the DOM (anti-theft, per spec),
          // so React 19's hydration check sees nonce="" vs our value and logs
          // a false-positive mismatch. CSP enforcement is unaffected.
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html:
              "try{if(!sessionStorage.getItem('atta-splash')){document.documentElement.classList.add('atta-splash-show');sessionStorage.setItem('atta-splash','1');if(window.matchMedia&&window.matchMedia('(pointer:fine)').matches){document.documentElement.style.backgroundColor='#f85f73';}}}catch(e){}",
          }}
        />
        {/* Auto-hiding scrollbars: mark `html.scrolling` while scrolling (any
            scroller, capture phase), clear it shortly after. CSS keeps the
            thumb transparent unless this class is set or the bar is hovered. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html:
              "(function(){var t,d=document.documentElement;addEventListener('scroll',function(){d.classList.add('scrolling');clearTimeout(t);t=setTimeout(function(){d.classList.remove('scrolling')},700)},{passive:true,capture:true})})()",
          }}
        />
        <AppSplash />
        {/* セッション切れ時の再ログインモーダル（書き込み API の 401 を捕捉） */}
        <ReauthProvider>
          <NavBarProvider>
            <Header />
            <main>{children}</main>
            <NavBar />
          </NavBarProvider>
        </ReauthProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
