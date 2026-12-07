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

export const metadata: Metadata = {
  appleWebApp: { capable: true, title: "旅點", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
  metadataBase: new URL("https://souvenir-reminder.vercel.app"),

  title: "旅點 TRIPIN｜每一站，都不錯過。",
  description: "收藏想買、想吃、想去的地方，旅途中靠近店家時提醒你。",

  openGraph: {
    title: "旅點 TRIPIN｜每一站，都不錯過。",
    description: "收藏想買、想吃、想去的地方，旅途中靠近店家時提醒你。",
    url: "https://souvenir-reminder.vercel.app",
    siteName: "旅點 TRIPIN",
    images: [
      {
        url: "/og-image.png",
        width: 1536,
        height: 1024,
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
