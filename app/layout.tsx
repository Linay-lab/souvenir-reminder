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
  appleWebApp: { capable: true, title: "旅點", statusBarStyle: "default" },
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
