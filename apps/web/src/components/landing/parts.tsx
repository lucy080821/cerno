import Link from "next/link";
import type { ReactNode } from "react";
import p from "./parts.module.css";

/**
 * Các mảnh giao diện của trang giới thiệu, dựng theo bộ mẫu thiết kế: nhãn nhỏ kiểu mono, nút tối có ô mũi tên,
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
// Hero: vòng cung các nguồn dữ liệu xoay quanh

type OrbitItem = { key: string; node: ReactNode; wide?: boolean };

const ORBIT: OrbitItem[] = [
  { key: "shopee", wide: true, node: <img src="/img/channels/shopee.webp" alt="Shopee" width={376} height={128} loading="lazy" decoding="async" draggable={false} /> },
  { key: "sheet", node: <span className={p.glyphTeal}><IconSheet /></span> },
  { key: "mail", node: <span className={p.glyphViolet}><IconMail /></span> },
  { key: "tiktok", wide: true, node: <img src="/img/channels/tiktok-shop.webp" alt="TikTok Shop" width={616} height={110} loading="lazy" decoding="async" draggable={false} /> },
  { key: "file", node: <span className={p.glyphInk}><IconFile /></span> },
  { key: "send", node: <span className={p.glyphTeal}><IconSend /></span> },
  { key: "chart", node: <span className={p.glyphViolet}><IconChart /></span> },
  { key: "box", node: <span className={p.glyphCoral}><IconBox /></span> },
  { key: "alert", node: <span className={p.glyphInk}><IconAlert /></span> },
  { key: "db", node: <span className={p.glyphTeal}><IconDatabase /></span> },
  { key: "sheet2", node: <span className={p.glyphViolet}><IconSheet /></span> },
  { key: "file2", node: <span className={p.glyphCoral}><IconFile /></span> },
];

/** Hai vòng cung mờ và các biểu tượng nguồn dữ liệu / kênh gửi tin chạy dọc cung. Chỉ phần nửa trên được thấy. */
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
            <div className={`${p.token} ${it.wide ? p.tokenWide : ""}`}>{it.node}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Hai thẻ nổi và hai ô biểu tượng ở góc hero: số liệu của shop mẫu (cùng nguồn với công cụ thử đổi giá bên dưới). */
export function HeroFloats({ orders, profit, margin, tone }: { orders: string; profit: string; margin: string; tone: "good" | "bad" }) {
  return (
    <>
      <div className={`${p.float} ${p.floatLeft}`}>
        <div className={p.floatTop}>
          <span className={p.dots}><img src="/img/channels/shopee.webp" alt="" width={376} height={128} loading="lazy" decoding="async" /></span>
          <span className={p.floatTag}>Shop mẫu</span>
        </div>
        <b>{`${orders} đơn`}</b>
        <small>Shopee và TikTok Shop · 30 ngày</small>
      </div>
      <div className={`${p.float} ${p.floatRight}`}>
        <small>Lãi cả shop trong 30 ngày</small>
        <div className={p.floatRow}>
          <b data-tone={tone} data-i18n-skip>{profit}</b>
          <span className={p.floatBadge}><IconShield size={14} /></span>
        </div>
        <small>{`Biên lãi ${margin}`}</small>
      </div>
      <div className={`${p.corner} ${p.cornerLeft}`} aria-hidden><IconFile size={22} /></div>
      <div className={`${p.corner} ${p.cornerRight}`} aria-hidden><IconDatabase size={22} /></div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Khung minh hoạ cho từng bước (hàng xen kẽ)

export function MockImport() {
  return (
    <div className={p.mock}>
      <div className={p.mockHead}>
        <b>Tải file đơn hàng</b>
        <span className={p.pill}>Shopee</span>
      </div>
      <div className={p.drop}>
        <span className={p.dropIcon}><IconFile size={22} /></span>
        <div>
          <b>don-hang-thang-11.xlsx</b>
          <small>Đã nhận ra các cột cần để tính lãi</small>
        </div>
      </div>
      <ul className={p.checks}>
        {["Ngày đặt", "Mã đơn", "SKU", "Doanh thu", "Phí sàn"].map((c) => (
          <li key={c}><span className={p.tick}><IconCheck size={12} /></span>{c}</li>
        ))}
      </ul>
    </div>
  );
}

export function MockCosts() {
  const rows: Array<[string, string, boolean]> = [
    ["AO-001", "82.000đ", false],
    ["AO-001-DEN", "82.000đ", true],
    ["AO-001-TRANG", "82.000đ", true],
    ["QD-210", "140.000đ", false],
  ];
  return (
    <div className={p.mock}>
      <div className={p.mockHead}>
        <b>Sản phẩm và giá vốn</b>
        <span className={p.pillTeal}>Dán từ Excel</span>
      </div>
      <table className={p.miniTable}>
        <thead><tr><th>SKU</th><th>Giá vốn</th></tr></thead>
        <tbody>
          {rows.map(([sku, cost, inherited]) => (
            <tr key={sku}>
              <td data-i18n-skip>{sku}</td>
              <td data-inherited={inherited} data-i18n-skip>{cost}{inherited && <em>Theo mã gốc</em>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MockSlip() {
  const lines: Array<[string, string, "plus" | "minus"]> = [
    ["Giá bán", "189.000đ", "plus"],
    ["Phí sàn", "−33.800đ", "minus"],
    ["Giá vốn", "−82.000đ", "minus"],
    ["Quảng cáo", "−21.000đ", "minus"],
  ];
  return (
    <div className={p.mock}>
      <div className={p.mockHead}>
        <b>Lãi của một đơn</b>
        <span className={p.pill}>Ví dụ minh hoạ</span>
      </div>
      <dl className={p.slip}>
        {lines.map(([k, v, t]) => (
          <div key={k}><dt>{k}</dt><dd data-t={t} data-i18n-skip>{v}</dd></div>
        ))}
        <div className={p.slipTotal}><dt>Lãi</dt><dd data-i18n-skip>+52.200đ</dd></div>
      </dl>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Bento: bốn ô minh hoạ

export function VizWaterfall() {
  const bars = [
    { x: 24, y: 24, h: 150, c: "ink", label: "Doanh thu" },
    { x: 118, y: 24, h: 32, c: "coral", label: "Phí sàn" },
    { x: 212, y: 56, h: 62, c: "coral", label: "Giá vốn" },
    { x: 306, y: 118, h: 26, c: "coral", label: "Quảng cáo" },
    { x: 400, y: 144, h: 30, c: "teal", label: "Lãi" },
  ];
  return (
    <svg className={p.vizSvg} viewBox="0 0 480 220" role="img" aria-label="Từ doanh thu tới lãi qua từng khoản phí">
      <defs>
        <linearGradient id="wf-ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d5efc" /><stop offset="1" stopColor="#14162b" /></linearGradient>
        <linearGradient id="wf-teal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4fe0cf" /><stop offset="1" stopColor="#19c3b1" /></linearGradient>
        <linearGradient id="wf-coral" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffb4a8" /><stop offset="1" stopColor="#f58a7a" /></linearGradient>
      </defs>
      <path d="M0 174.5h480" stroke="rgba(20,22,43,.1)" />
      {bars.slice(0, -1).map((b, i) => {
        const next = bars[i + 1]!;
        const y = i === 0 ? b.y : b.y + b.h;
        return <path key={b.label} d={`M${b.x + 58} ${y}H${next.x}`} stroke="rgba(20,22,43,.22)" strokeDasharray="3 4" />;
      })}
      {bars.map((b) => (
        <g key={b.label}>
          <rect x={b.x} y={b.y} width="58" height={b.h} rx="9" fill={`url(#wf-${b.c})`} />
          <text x={b.x + 29} y="198" textAnchor="middle" fontSize="12" fill="#565f7a">{b.label}</text>
        </g>
      ))}
    </svg>
  );
}

export function VizOrders() {
  const rows: Array<{ id: string; name: string; amount: string; status: string; tone: "good" | "bad" }> = [
    { id: "№26110482", name: "Áo thun basic · Shopee", amount: "+18.500đ", status: "Lãi", tone: "good" },
    { id: "№26110483", name: "Bình giữ nhiệt · TikTok Shop", amount: "−6.200đ", status: "Lỗ", tone: "bad" },
  ];
  return (
    <div className={p.vizOrders}>
      <div className={p.segHead}>
        <b>Đơn hàng</b>
        <div className={p.seg}><span data-on>Tất cả</span><span>Lỗ</span><span>Lãi mỏng</span></div>
        <span className={p.segIcon}><IconBox size={18} /></span>
      </div>
      {rows.map((r) => (
        <div key={r.id} className={p.orderRow}>
          <span className={p.orderIcon}><IconBox size={20} /></span>
          <div className={p.orderMain}><b data-i18n-skip>{r.id}</b><small data-i18n-skip>{r.name}</small></div>
          <div className={p.orderEnd}><b data-i18n-skip>{r.amount}</b><small data-tone={r.tone}>{r.status}</small></div>
        </div>
      ))}
    </div>
  );
}

export function VizAlert() {
  return (
    <div className={p.vizAlert}>
      <div className={p.notifyStack}>
        <div className={p.notifyGhost} />
        <div className={p.notify}>
          <span className={p.notifyIcon}><IconAlert size={20} /></span>
          <div>
            <small><i /> Mới</small>
            <b>Sản phẩm đang lỗ</b>
            <small>Hôm nay</small>
          </div>
        </div>
      </div>
      <div className={p.radar}>
        <span className={p.radarSweep} />
        <span className={p.radarCore}><IconAlert size={26} /></span>
        <span className={`${p.radarDot} ${p.dotA}`}><IconBox size={16} /></span>
        <span className={`${p.radarDot} ${p.dotB}`}><IconBox size={16} /></span>
        <span className={`${p.radarDot} ${p.dotC}`}><IconBox size={14} /></span>
      </div>
    </div>
  );
}

export function VizTrend() {
  return (
    <div className={p.vizTrend}>
      <div className={p.segHead}>
        <b>Lãi theo ngày</b>
        <div className={p.seg}><span data-on>Ngày</span><span>Tuần</span><span>Tháng</span></div>
        <span className={p.segIcon}><IconChart size={18} /></span>
      </div>
      <div className={p.chartArea}>
        <svg viewBox="0 0 640 240" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="tr-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#19c3b1" stopOpacity=".28" /><stop offset="1" stopColor="#19c3b1" stopOpacity="0" /></linearGradient>
          </defs>
          {[90, 190, 290, 390, 490, 590].map((x) => <path key={x} d={`M${x} 0V240`} stroke="rgba(20,22,43,.07)" strokeDasharray="3 5" />)}
          <path d="M0 150C60 142 90 190 130 196C170 202 190 110 240 80C290 50 320 96 360 140C400 184 420 150 470 130C520 110 560 100 640 120" fill="none" stroke="rgba(20,22,43,.22)" strokeWidth="2.4" />
          <path d="M0 120C50 112 70 168 120 176C170 184 200 70 262 38C324 6 350 100 392 148C434 196 470 188 520 150C570 112 600 92 640 116V240H0Z" fill="url(#tr-fill)" />
          <path d="M0 120C50 112 70 168 120 176C170 184 200 70 262 38C324 6 350 100 392 148C434 196 470 188 520 150C570 112 600 92 640 116" fill="none" stroke="#19c3b1" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
        <div className={p.tip}><i /><span><small data-i18n-skip>16/11</small><b>+1,2 triệu</b></span></div>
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
