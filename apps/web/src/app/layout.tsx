import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { site } from "@/lib/site";
import { siteUrl } from "@/lib/seo";
import { I18nRoot } from "@/components/i18n/I18nRoot";
import { SourceCapture } from "@/components/SourceCapture";
import { DialogProvider } from "@/components/ui/DialogProvider";
import "./globals.css";
import "./theme-tokens.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: site.titles.vi,
  description: site.descriptions.vi,
  applicationName: site.name,
  alternates: { canonical: "/" },
  keywords: ["tạo dashboard", "dashboard Google Sheets", "phần mềm làm dashboard", "báo cáo trực quan", "biểu đồ từ Google Sheets", "nhúng dashboard vào website", "công cụ BI"],
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: site.name,
    title: site.titles.vi,
    description: site.descriptions.vi,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: site.titles.vi, description: site.descriptions.vi },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#f4f5fa", colorScheme: "light" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      {/* Extension trình duyệt (ColorZilla, Grammarly...) hay chèn attribute vào <body> trước khi React chạy. */}
      <body suppressHydrationWarning>
        <I18nRoot />
        <SourceCapture />
        <DialogProvider>{children}</DialogProvider>
      </body>
    </html>
  );
}
