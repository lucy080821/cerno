"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Spinner } from "@/components/Spinner";
import { refreshUsage, useUsageStore } from "@/components/publish/library-store";
import { AutoRenew } from "@/components/upgrade/AutoRenew";
import { formatBytes } from "@/lib/plan";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

export function PlanSection() {
  const usage = useUsageStore((x) => x.usage);
  useEffect(() => refreshUsage(), []);
  if (!usage) return <Spinner />;
  const meters = [
    { label: "Dung lượng", used: usage.storage.used, max: usage.storage.max, text: `${formatBytes(usage.storage.used)} / ${formatBytes(usage.storage.max)}` },
    { label: "Kênh", used: usage.channels.used, max: usage.channels.max, text: `${usage.channels.used} / ${usage.channels.max}` },
  ];
  return (
    <section className={p.panel}>
      <div className={s.line}>
        <div><b>Gói đang dùng</b><small>{usage.planLabel}</small></div>
        <Link href="/upgrade" className={`${p.btn} ${usage.plan === "free" ? p.primary : ""}`}>{usage.plan === "free" ? "Nâng cấp" : "Xem bảng gói"}</Link>
      </div>
      {meters.map((m) => (
        <div key={m.label} className={s.meter}>
          <div className={p.row}><b>{m.label}</b><span className={p.spacer} /><span data-i18n-skip>{m.text}</span></div>
          <div className={p.bar} aria-hidden><div className={p.barFill} style={{ width: `${Math.min(100, m.max ? (m.used / m.max) * 100 : 0)}%` }} /></div>
        </div>
      ))}
      <div className={s.renew}><AutoRenew /></div>
    </section>
  );
}
