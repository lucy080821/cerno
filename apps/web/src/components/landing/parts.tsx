import Link from "next/link";
import type { ReactNode } from "react";
import { PlatformIcon } from "@/components/publish/PlatformIcon";
import p from "./parts.module.css";

/**
 * Các mảnh giao diện của trang giới thiệu app quản lý media, dựng theo bộ mẫu thiết kế: nhãn nhỏ kiểu mono, nút tối có ô mũi tên,
 * vòng cung các biểu tượng xoay quanh, ô "bento" và các khung minh hoạ giao diện.
 * Toàn bộ là server component, không cần JS ở trình duyệt (hiệu ứng chỉ bằng CSS).
 * Số liệu trong khung minh hoạ là ví dụ, không phải số của người dùng.
 */

// ---------------------------------------------------------------------------------------------
// Biểu tượng

type IconProps = { size?: number };
const base = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: false });

export const IconArrow = ({ size = 16 }: IconProps) => (
  <svg {...base(size)}><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
);
export const IconSpark = ({ size = 18 }: IconProps) => (
  <svg {...base(size)}><path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7Z" /><path d="M19 17v4M17 19h4" /></svg>
);
export const IconSheet = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><rect x="4" y="3.5" width="16" height="17" rx="3" /><path d="M4 9.5h16M4 15h16M10 9.5v11" /></svg>
);
export const IconFile = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><path d="M14 3.5H8A2.5 2.5 0 0 0 5.5 6v12A2.5 2.5 0 0 0 8 20.5h8a2.5 2.5 0 0 0 2.5-2.5V8Z" /><path d="M14 3.5V8h4.5" /></svg>
);
export const IconMail = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><rect x="3.5" y="5.5" width="17" height="13" rx="3" /><path d="m4.5 8 7.5 5.5L19.5 8" /></svg>
);
export const IconSend = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><path d="M20.5 4 3.5 11l6 2.5L11.5 20l3-4.5 4.5 3Z" /><path d="m9.5 13.5 11-9.5" /></svg>
);
export const IconChart = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><path d="M4 19.5h16" /><path d="M7 16v-4M12 16V7M17 16v-6" /></svg>
);
export const IconBox = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><path d="m12 3 8 4.2v9.6L12 21l-8-4.2V7.2Z" /><path d="m4.3 7.4 7.7 4.2 7.7-4.2M12 11.6V21" /></svg>
);
export const IconAlert = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><path d="M12 4 3.5 19h17Z" /><path d="M12 10v4.2M12 17v.01" /></svg>
);
export const IconShield = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><path d="M12 3.2 5 6v5.6c0 4.2 2.8 7.6 7 9.2 4.2-1.6 7-5 7-9.2V6Z" /><path d="m9 12 2.2 2.2L15.2 10" /></svg>
);
export const IconTrash = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7" /><path d="M10 11v5M14 11v5" /></svg>
);
export const IconDatabase = ({ size = 22 }: IconProps) => (
  <svg {...base(size)}><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></svg>
);
export const IconCheck = ({ size = 14 }: IconProps) => (
  <svg {...base(size)} strokeWidth={2.6}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);

// ---------------------------------------------------------------------------------------------
// Nhãn nhỏ, nút

/** Nhãn nhỏ viết hoa kiểu mono, có chấm đầu dòng. */
export function Eyebrow({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "dark" }) {
  return <span className={`${p.eyebrow} ${tone === "dark" ? p.eyebrowDark : ""}`}>{children}</span>;
}

/**
 * Nút kiểu mẫu: nền tối + ô mũi tên nhấn màu teal (`dark`), nền sáng (`light`), nền teal (`teal`), hoặc nút phụ mờ có biểu tượng (`ghost`).
 * `href` bắt đầu bằng `#` hoặc `mailto:` thì dùng thẻ a thường.
 */
export function Cta({
  href, children, tone = "dark", size = "md", icon,
}: { href: string; children: ReactNode; tone?: "dark" | "light" | "teal" | "ghost" | "outline"; size?: "sm" | "md"; icon?: ReactNode }) {
  const cls = `${p.cta} ${p[`cta_${tone}`]} ${size === "sm" ? p.ctaSm : ""}`;
  const inner = (
    <>
      {tone === "ghost" && <span className={p.ctaIcon}>{icon ?? <IconSpark size={size === "sm" ? 15 : 18} />}</span>}
      <span>{children}</span>
      {tone !== "ghost" && tone !== "outline" && <span className={p.ctaArrow}><IconArrow size={size === "sm" ? 14 : 16} /></span>}
    </>
  );
  return href.startsWith("#") || href.startsWith("mailto:") ? <a className={cls} href={href}>{inner}</a> : <Link className={cls} href={href}>{inner}</Link>;
}

// ---------------------------------------------------------------------------------------------
// Hero: vòng cung các nền tảng và công cụ quanh một video

type OrbitItem = { key: string; node: ReactNode };

const ORBIT: OrbitItem[] = [
  { key: "fb", node: <span className={p.glyphViolet}><PlatformIcon platform="facebook" size={22} /></span> },
  { key: "sheet", node: <span className={p.glyphTeal}><IconFile /></span> },
  { key: "yt", node: <span className={p.glyphCoral}><PlatformIcon platform="youtube" size={22} /></span> },
  { key: "tt", node: <span className={p.glyphInk}><PlatformIcon platform="tiktok" size={22} /></span> },
  { key: "file", node: <span className={p.glyphInk}><IconFile /></span> },
  { key: "send", node: <span className={p.glyphTeal}><IconSend /></span> },
  { key: "ig", node: <span className={p.glyphCoral}><PlatformIcon platform="instagram" size={22} /></span> },
  { key: "mail", node: <span className={p.glyphViolet}><IconMail /></span> },
  { key: "li", node: <span className={p.glyphViolet}><PlatformIcon platform="linkedin" size={22} /></span> },
  { key: "db", node: <span className={p.glyphTeal}><IconDatabase /></span> },
  { key: "alert", node: <span className={p.glyphInk}><IconAlert /></span> },
  { key: "chart", node: <span className={p.glyphCoral}><IconChart /></span> },
];

/** Hai vòng cung mờ và các biểu tượng nền tảng / công cụ chạy dọc cung. Chỉ phần nửa trên được thấy. */
export function Orbit() {
  const step = 360 / ORBIT.length;
  return (
    <div className={p.orbit} aria-hidden>
      <div className={p.ringOuter} />
      <div className={p.ringInner} />
      <div className={p.ringCore} />
      <div className={p.spin}>
        {ORBIT.map((it, i) => (
          <div key={it.key} className={p.slot} style={{ ["--a" as string]: `${i * step}deg` }}>
            <div className={p.token}>{it.node}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Hai thẻ nổi ở góc hero: một video mẫu đăng lên nhiều nền tảng (minh hoạ, không phải số của người dùng). */
export function HeroFloats() {
  return (
    <>
      <div className={`${p.float} ${p.floatLeft}`}>
        <div className={p.floatTop}>
          <span className={p.dots}><PlatformIcon platform="facebook" size={18} /><PlatformIcon platform="youtube" size={18} /><PlatformIcon platform="tiktok" size={18} /></span>
          <span className={p.floatTag}>Video mẫu</span>
        </div>
        <b>Đăng cùng lúc 3 nền tảng</b>
        <small>Mỗi nền tảng một caption riêng</small>
      </div>
      <div className={`${p.float} ${p.floatRight}`}>
        <small>Lịch đăng tuần này</small>
        <div className={p.floatRow}>
          <b>9 bài</b>
          <span className={p.floatBadge}><IconSend size={14} /></span>
        </div>
        <small>Hẹn giờ theo giờ Việt Nam</small>
      </div>
      <div className={`${p.corner} ${p.cornerLeft}`} aria-hidden><IconFile size={22} /></div>
      <div className={`${p.corner} ${p.cornerRight}`} aria-hidden><IconSpark size={22} /></div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Khung minh hoạ cho từng bước (hàng xen kẽ)

export function MockUpload() {
  return (
    <div className={p.mock}>
      <div className={p.mockHead}>
        <b>Thư viện video</b>
        <span className={p.pill}>Tải lên</span>
      </div>
      <div className={p.drop}>
        <span className={p.dropIcon}><IconFile size={22} /></span>
        <div>
          <b>buoi-sang-cafe.mp4</b>
          <small>Đọc được thời lượng, kích thước và ảnh bìa</small>
        </div>
      </div>
      <ul className={p.checks}>
        {["Thời lượng 0:42", "1080 × 1920", "Ảnh bìa tự động", "Đã lưu riêng tư"].map((c) => (
          <li key={c}><span className={p.tick}><IconCheck size={12} /></span>{c}</li>
        ))}
      </ul>
    </div>
  );
}

export function MockEditor() {
  const clips: Array<[string, string]> = [["0%", "38%"], ["38%", "24%"], ["62%", "38%"]];
  return (
    <div className={p.mock}>
      <div className={p.mockHead}>
        <b>Sửa nhanh</b>
        <span className={p.pillTeal}>Tuỳ chọn</span>
      </div>
      <div className={p.tlTrack}>
        {clips.map(([l, w], i) => (
          <span key={i} className={p.tlClip} style={{ left: l, width: w }} />
        ))}
        <span className={p.tlPlayhead} style={{ left: "44%" }} />
      </div>
      <div className={p.tlLane}>
        <span className={p.tlB} style={{ left: "12%", width: "22%" }}>B-roll · coffee</span>
      </div>
      <div className={p.tlLane}>
        <span className={p.tlT} style={{ left: "30%", width: "34%" }}>Giảm 20% hôm nay</span>
      </div>
      <ul className={p.checks}>
        {["Cắt và ghép", "Xoá khoảng lặng", "Chèn chữ", "B-roll từ Pixabay"].map((c) => (
          <li key={c}><span className={p.tick}><IconCheck size={12} /></span>{c}</li>
        ))}
      </ul>
    </div>
  );
}

export function MockPublish() {
  const rows: Array<{ p: "facebook" | "youtube" | "tiktok"; when: string; state: string; tone: "good" | "wait" }> = [
    { p: "facebook", when: "Hôm nay 19:00", state: "Đã hẹn", tone: "wait" },
    { p: "youtube", when: "Hôm nay 19:00", state: "Đã hẹn", tone: "wait" },
    { p: "tiktok", when: "Đã đăng 19:00", state: "Xong", tone: "good" },
  ];
  return (
    <div className={p.mock}>
      <div className={p.mockHead}>
        <b>Đăng bài</b>
        <span className={p.pill}>Một video</span>
      </div>
      <ul className={p.checks}>
        {rows.map((r) => (
          <li key={r.p}>
            <span className={p.tick}><PlatformIcon platform={r.p} size={12} /></span>
            <span style={{ flex: 1 }}>{r.when}</span>
            <small data-tone={r.tone}>{r.state}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Bento: bốn ô minh hoạ

export function VizLibrary() {
  /** Ảnh minh hoạ (SVG, public/img/landing): đại diện cho video mẫu, không phải ảnh chụp thật. */
  const tiles = [
    { t: "Cà phê sáng", src: "/img/landing/coffee.svg" },
    { t: "Ra mắt sản phẩm", src: "/img/landing/product.svg" },
    { t: "Hướng dẫn 60s", src: "/img/landing/guide.svg" },
    { t: "Cảm ơn khách", src: "/img/landing/thanks.svg" },
  ];
  return (
    <div className={p.vizOrders}>
      <div className={p.segHead}>
        <b>Thư viện</b>
        <div className={p.seg}><span data-on>Video</span><span>Ảnh</span><span>Short</span></div>
        <span className={p.segIcon}><IconSheet size={18} /></span>
      </div>
      <div className={p.libGrid}>
        {tiles.map((tile) => (
          <div key={tile.t} className={p.libTile}>
            <img src={tile.src} alt="" loading="lazy" draggable={false} />
            <small>{tile.t}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

export function VizCalendar() {
  const rows: Array<{ id: string; name: string; when: string; p: "facebook" | "youtube" | "tiktok" }> = [
    { id: "19:00 · T2", name: "Cà phê sáng", when: "Facebook", p: "facebook" },
    { id: "20:30 · T4", name: "Hướng dẫn 60s", when: "YouTube", p: "youtube" },
  ];
  return (
    <div className={p.vizOrders}>
      <div className={p.segHead}>
        <b>Lịch đăng</b>
        <div className={p.seg}><span data-on>Tuần</span><span>Tháng</span></div>
        <span className={p.segIcon}><IconSend size={18} /></span>
      </div>
      {rows.map((r) => (
        <div key={r.id} className={p.orderRow}>
          <span className={p.orderIcon}><PlatformIcon platform={r.p} size={18} /></span>
          <div className={p.orderMain}><b>{r.name}</b><small>{r.when}</small></div>
          <div className={p.orderEnd}><b>{r.id}</b><small data-tone="good">Đã hẹn</small></div>
        </div>
      ))}
    </div>
  );
}

export function VizBroll() {
  return (
    <div className={p.vizAlert}>
      <div className={p.radar}>
        <span className={p.radarSweep} />
        <span className={p.radarCore}><IconSpark size={26} /></span>
        <span className={`${p.radarDot} ${p.dotA}`}><IconFile size={16} /></span>
        <span className={`${p.radarDot} ${p.dotB}`}><IconFile size={16} /></span>
        <span className={`${p.radarDot} ${p.dotC}`}><IconFile size={14} /></span>
      </div>
    </div>
  );
}

export function VizInsight() {
  return (
    <div className={p.vizTrend}>
      <div className={p.segHead}>
        <b>Lượt xem 7 ngày</b>
        <div className={p.seg}><span data-on>Video</span><span>Kênh</span></div>
        <span className={p.segIcon}><IconChart size={18} /></span>
      </div>
      <div className={p.chartArea}>
        <svg viewBox="0 0 640 240" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="tr-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d5efc" stopOpacity=".26" /><stop offset="1" stopColor="#6d5efc" stopOpacity="0" /></linearGradient>
          </defs>
          {[90, 190, 290, 390, 490, 590].map((x) => <path key={x} d={`M${x} 0V240`} stroke="rgba(20,22,43,.07)" strokeDasharray="3 5" />)}
          <path d="M0 170C60 160 90 180 130 150C170 120 190 130 240 100C290 70 320 110 360 80C400 50 420 70 470 40C520 14 560 30 640 20V240H0Z" fill="url(#tr-fill)" />
          <path d="M0 170C60 160 90 180 130 150C170 120 190 130 240 100C290 70 320 110 360 80C400 50 420 70 470 40C520 14 560 30 640 20" fill="none" stroke="#6d5efc" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
        <div className={p.tip}><i /><span><small data-i18n-skip>Hôm qua</small><b>+12%</b></span></div>
        <div className={p.axis} aria-hidden data-i18n-skip>{["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => <span key={d}>{d}</span>)}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Ô bento và hàng xen kẽ

export function BentoCard({ title, body, wide, children }: { title: string; body: string; wide?: boolean; children: ReactNode }) {
  return (
    <article className={`${p.bento} ${wide ? p.bentoWide : p.bentoNarrow}`}>
      <div className={p.bentoViz}>{children}</div>
      <h3>{title}</h3>
      <p>{body}</p>
    </article>
  );
}

export function FeatureRow({
  eyebrow, title, body, cta, href, reverse, children,
}: { eyebrow: ReactNode; title: string; body: string; cta: string; href: string; reverse?: boolean; children: ReactNode }) {
  return (
    <div className={`${p.row} ${reverse ? p.rowReverse : ""}`}>
      <div className={p.rowText}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h3>{title}</h3>
        <p>{body}</p>
        <Cta href={href} size="sm">{cta}</Cta>
      </div>
      <div className={p.rowViz}>{children}</div>
    </div>
  );
}
