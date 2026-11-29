import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { AppLauncher } from "@/components/apps/AppLauncher";
import apps from "@/components/apps/apps.module.css";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { requirePageUser } from "@/app/(app)/page-user";
import { configuredRootDomain, sharedCookieDomain } from "@/lib/verticals/registry";

export const metadata: Metadata = { title: "Ứng dụng", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Bảng chọn ứng dụng: trang đích mặc định sau đăng nhập. Cần đăng nhập (middleware + requirePageUser). */
export default async function AppsPage() {
  await requirePageUser();
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0]!.trim();
  const protocol = (h.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https")).split(",")[0]!.trim();
  const [hostname, port = ""] = host.split(":");
  return (
    <main className={apps.page}>
      <header className={apps.top}>
        <Link href="/"><Brand size={26} tone="strong" /></Link>
        <span className={apps.spacer} />
        <Link href="/guide">Hướng dẫn</Link>
        <LangSwitch compact />
      </header>
      <div className={apps.body}>
        <h1>Ứng dụng của bạn</h1>
        <p className={apps.sub}>Chọn một ứng dụng để bắt đầu. Cùng một tài khoản và một nguồn dữ liệu cho tất cả.</p>
        <div className={apps.panel}>
          <AppLauncher loc={{ protocol, hostname: hostname ?? "", port }} cookieDomain={sharedCookieDomain(host, configuredRootDomain())} />
        </div>
      </div>
    </main>
  );
}
