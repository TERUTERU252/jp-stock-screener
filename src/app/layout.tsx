import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "日本株マルチ・スクリーナー | 新高値ブレイク・配当ちゅりお式",
  description:
    "新高値ブレイク投資（DUKE。式）と配当ちゅりおさん（高配当・増配株）の日本株スクリーニングをタブで切り替えて毎日チェックできるWebアプリ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
