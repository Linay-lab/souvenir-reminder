import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#FBF7EF",
  viewportFit: "cover",
};

// 分享預覽要指向「這個網站自己」的網址：Beta 用 tripin-beta，正式站維持原網址。
const siteUrl =
  process.env.VERCEL_GIT_COMMIT_REF === "feature-travel-dashboard-20261024"
    ? "https://tripin-beta.vercel.app"
    : "https://souvenir-reminder.vercel.app";

export const metadata: Metadata = {
  // 從主畫面打開時，iPhone 先顯示這張啟動圖（奶油底＋小旅），不再是一片黑
  appleWebApp: {
    capable: true, title: "旅點", statusBarStyle: "default",
    startupImage: [
      { url: "/splash/splash-1320x2868.png", media: "(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-1206x2622.png", media: "(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-1290x2796.png", media: "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-1179x2556.png", media: "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-1284x2778.png", media: "(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-1170x2532.png", media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-1125x2436.png", media: "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-1242x2688.png", media: "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" },
      { url: "/splash/splash-828x1792.png", media: "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" },
      { url: "/splash/splash-750x1334.png", media: "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" },
      { url: "/splash/splash-640x1136.png", media: "(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" },
    ],
  },
  icons: { apple: "/apple-touch-icon.png" },
  metadataBase: new URL(siteUrl),

  title: "旅點 TRIPIN｜每一站，都不錯過。",
  description: "收藏想買、想吃、想去的地方，旅途中靠近店家時提醒你。",

  openGraph: {
    title: "旅點 TRIPIN｜每一站，都不錯過。",
    description: "收藏想買、想吃、想去的地方，旅途中靠近店家時提醒你。",
    url: siteUrl,
    siteName: "旅點 TRIPIN",
    images: [
      {
        url: "/og-tripin.png",
        width: 1200,
        height: 630,
        alt: "旅點 TRIPIN",
      },
    ],
    locale: "zh_TW",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="zh-Hant"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
