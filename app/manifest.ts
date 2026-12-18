import type { MetadataRoute } from "next";

// 讓旅點可以「加入主畫面」，像 App 一樣全螢幕開啟（PWA）。
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "旅點 TRIPIN",
    short_name: "旅點",
    description: "收藏想買、想吃、想去的地方，旅途中靠近店家時提醒你。每一站，都不錯過。",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "zh-Hant",
    background_color: "#FBF7EF",
    theme_color: "#FBF7EF",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
