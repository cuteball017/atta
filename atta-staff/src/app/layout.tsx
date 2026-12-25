import type { Metadata, Viewport } from "next";
import { Noto_Sans_JP, Noto_Sans_SC } from "next/font/google";
import "./globals.css";
import { ja } from "@/messages/ja";
import NavBar from "@/components/navBar/navBar";
import { LangProvider } from "@/components/i18n/langProvider";
import RegisterSW from "@/components/pwa/registerSW";

// Purpose-built fonts for Japanese and Simplified Chinese, with a Medium (500)
// base + Bold (700) so CJK reads a touch heavier and weights render correctly.
// preload:false — CJK files are large; load on demand and swap in.
const notoJp = Noto_Sans_JP({
  weight: ["500", "700"],
  display: "swap",
  preload: false,
  variable: "--font-jp",
});
const notoSc = Noto_Sans_SC({
  weight: ["500", "700"],
  display: "swap",
  preload: false,
  variable: "--font-sc",
});

// Every page depends on per-request session cookies (validated in middleware),
// so static prerendering would be inconsistent. Force dynamic rendering.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: ja.app.name,
  description: ja.app.tagline,
  // iOS Safari: launch standalone (no Safari chrome) when added to the home
  // screen. Android/desktop use the manifest's display mode.
  appleWebApp: {
    capable: true,
    title: "ATTA",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#FFF8F9",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className={`${notoJp.variable} ${notoSc.variable}`}>
      <body>
        <RegisterSW />
        <div id="appRoot">
          {/* App-wide language scope (login, MFA and main share it). */}
          <LangProvider>
            <main>{children}</main>
            <NavBar />
          </LangProvider>
        </div>
      </body>
    </html>
  );
}
