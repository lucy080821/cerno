import type { ReactNode } from "react";
import Link from "next/link";
import s from "./admin.module.css";

export function Kpi({ label, value, note, delta, tone }: { label: string; value: string; note?: string; delta?: string | null; tone?: "up" | "down" | "warn" }) {
  return (
    <div className={s.card}>
      <div className={s.kpiLabel}>
        <span>{label}</span>
        {delta ? <span className={delta.startsWith("-") ? s.down : s.up}>{delta}</span> : null}
      </div>
      <div className={`${s.kpiValue} ${tone === "up" ? s.up : tone === "down" ? s.down : tone === "warn" ? s.warnText : ""}`}>{value}</div>
      {note ? <div className={s.kpiNote}>{note}</div> : null}
    </div>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={s.section}>
      <div className={s.sectionHead}>
        <h2>{title}</h2>
        {hint ? <span>{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

export function PageHead({ title, sub, hello }: { title: string; sub?: string; hello?: string }) {
  return (
    <div>
      {hello ? <div className={s.hello}>{hello}</div> : null}
      <h1 className={s.title}>{title}</h1>
      {sub ? <p className={s.sub}>{sub}</p> : null}
    </div>
  );
}

export function Tabs({ items, current }: { items: { href: string; label: string }[]; current: string }) {
  return (
    <nav className={s.tabs}>
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={`${s.tab} ${i.href === current ? s.tabOn : ""}`}>{i.label}</Link>
      ))}
    </nav>
  );
}

export function RangeChips({ base, current, options = [7, 30, 90] }: { base: string; current: number; options?: readonly number[] }) {
  return (
    <div className={s.range}>
      {options.map((d) => (
        <Link key={d} href={`${base}?days=${d}`} className={`${s.chip} ${current === d ? s.chipOn : ""}`}>{`${d} ngày`}</Link>
      ))}
    </div>
  );
}

export function Alert({ tone, children }: { tone: "bad" | "warn" | "ok"; children: ReactNode }) {
  return (
    <div className={`${s.alert} ${tone === "bad" ? s.alertBad : tone === "warn" ? s.alertWarn : s.alertOk}`}>
      <i />
      <div>{children}</div>
    </div>
  );
}

export function NoData() {
  return (
    <div className={s.card}>
      <h3>Chưa có số liệu</h3>
      <p className={s.hint}>Hàm số liệu chưa có trên Supabase. Chạy migration <code>0043_admin.sql</code> rồi tải lại trang.</p>
    </div>
  );
}

export function Denied() {
  return (
    <div className={s.card}>
      <h3>Không đủ quyền</h3>
      <p className={s.hint}>Vai trò của bạn không có quyền xem mục này.</p>
    </div>
  );
}
