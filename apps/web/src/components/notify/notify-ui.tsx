import type { ReactNode } from "react";
import ui from "./notify-ui.module.css";

/** Khối khung dùng chung cho hai trang Cảnh báo và Báo cáo định kỳ (thuần trình bày, dựng được ở server). */

export type Tone = "brand" | "good" | "bad" | "warn" | "mute";

const ICONS: Record<"bell" | "mail", ReactNode> = {
  bell: <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Zm4 9.5a2 2 0 0 0 4 0" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7.5 8 6 8-6" /></>,
};

export function GlyphTile({ name }: { name: keyof typeof ICONS }) {
  return (
    <span className={ui.tile} aria-hidden>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>
    </span>
  );
}

/** Đầu trang: biểu tượng, tên trang, mô tả, nút hành động chính. */
export function PageHead({ icon, title, desc, action }: { icon: keyof typeof ICONS; title: string; desc: string; action?: ReactNode }) {
  return (
    <header className={ui.head}>
      <GlyphTile name={icon} />
      <div className={ui.headText}>
        <h2>{title}</h2>
        <p>{desc}</p>
      </div>
      {action && <div className={ui.headAction}>{action}</div>}
    </header>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className={ui.stats}>{children}</div>;
}

export function Stat({ label, value, note, tone = "brand" }: { label: string; value: ReactNode; note?: string; tone?: Tone }) {
  return (
    <div className={`${ui.stat} ${ui[`t_${tone}`]}`}>
      <span className={ui.statLabel}>{label}</span>
      <span className={ui.statValue}>{value}</span>
      {note && <span className={ui.statNote}>{note}</span>}
    </div>
  );
}

/** Nhãn trạng thái có chấm màu. */
export function Pill({ tone = "mute", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`${ui.pill} ${ui[`t_${tone}`]}`}>{children}</span>;
}

/** Khung nội dung có tiêu đề. */
export function Panel({ id, title, aside, children }: { id?: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className={ui.panel}>
      <div className={ui.panelHead}>
        <h3>{title}</h3>
        {aside && <span>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** Chữ cái đầu để làm ảnh đại diện của người nhận. */
export function initialOf(name: string): string {
  const t = name.trim();
  return t ? Array.from(t)[0].toUpperCase() : "?";
}

export function Avatar({ name }: { name: string }) {
  return <span className={ui.avatar} aria-hidden data-i18n-skip>{initialOf(name)}</span>;
}
