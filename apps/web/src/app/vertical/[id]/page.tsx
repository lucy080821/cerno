import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppIcon } from "@/components/apps/AppIcons";
import apps from "@/components/apps/apps.module.css";
import { Brand } from "@/components/Brand";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { isVerticalId, verticalById } from "@/lib/verticals/registry";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Trang chủ của subdomain vertical chưa làm xong (middleware rewrite "/" của ad./social./digital. về đây). */
export default async function VerticalSoon({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVerticalId(id)) notFound();
  const v = verticalById(id);
  return (
    <main className={apps.soon} data-vertical={v.id}>
      <LangSwitch floating />
      <div className={apps.soonCard}>
        <Brand size={26} tone="strong" />
        <span className={apps.icon}><AppIcon id={v.id} c={v.accent} /></span>
        <h1>{v.name}</h1>
        <p>{v.blurb}</p>
        <p>Ứng dụng này đang được xây dựng.</p>
        <p>Subdomain đã sẵn sàng, tính năng sẽ mở sau. Bạn vẫn dùng được các ứng dụng khác bằng cùng một tài khoản.</p>
        <Link className={apps.cta} href="/apps">Về bảng chọn ứng dụng</Link>
      </div>
    </main>
  );
}
