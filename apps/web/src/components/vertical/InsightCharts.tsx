import { useId } from "react";
import { PagedRows } from "@/components/ui/Pager";
import { HBars } from "@/components/profit/charts";
import { compact, count, dayText, pct } from "@/components/profit/format";
import profit from "@/components/profit/profit.module.css";
import { judge, type Block, type CampaignRow, type PageRow, type PlatformRow, type QueryRow, type SourceRow } from "@/lib/verticals/insights";
import { useAdBench } from "./ad-bench";
import { VerdictBadge } from "./AdVerdictCard";
import { BudgetEstimator } from "./BudgetEstimator";
import { DURATION_AXIS, weekdayName } from "./insight-text";
import styles from "./insights.module.css";

const GOOD = "var(--green)";
const BASE = "var(--brand-a)";

/** 20 video gần nhất theo thời gian, vạch đứt là mức bình thường của kênh; cột nhạt = video còn quá mới để so sánh. */
function RecentBars({ points, baseline }: { points: { label: string; value: number; young: boolean }[]; baseline: number }) {
  const w = 640, h = 220, pt = 18, pb = 34, ih = h - pt - pb;
  const max = Math.max(1, baseline, ...points.map((p) => p.value));
  const slot = w / points.length, bw = Math.max(6, slot * 0.66);
  const Y = (v: number) => pt + ih - (v / max) * ih;
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" style={{ display: "block" }}>
        {points.map((p, i) => {
          const cx = slot * (i + 0.5);
          return (
            <g key={i}>
              <rect x={cx - bw / 2} y={Y(p.value)} width={bw} height={Math.max(2, pt + ih - Y(p.value))} rx={3} fill={BASE} opacity={p.young ? 0.35 : p.value >= baseline ? 0.95 : 0.6} />
              {(i % Math.ceil(points.length / 7) === 0 || i === points.length - 1) && <text x={cx} y={h - 12} textAnchor="middle" fontSize={11} fill="var(--muted)">{p.label}</text>}
            </g>
          );
        })}
        <line x1={0} x2={w} y1={Y(baseline)} y2={Y(baseline)} stroke="var(--muted)" strokeDasharray="4 4" />
        <text x={w} y={Y(baseline) - 5} textAnchor="end" fontSize={11} fill="var(--muted)">{compact(baseline)}</text>
      </svg>
      <div className={styles.legend}>
        <span><i style={{ background: BASE, opacity: 0.95 }} />Trên mức bình thường</span>
        <span><i style={{ background: BASE, opacity: 0.6 }} />Dưới mức bình thường</span>
        <span><i style={{ background: BASE, opacity: 0.35 }} />Đăng chưa đủ 3 tuần</span>
      </div>
    </>
  );
}

function WeeklyLine({ points }: { points: { label: string; value: number }[] }) {
  const gid = useId();
  const w = 640, h = 200, pt = 16, pb = 30, px = 12, ih = h - pt - pb;
  // Trục không bắt đầu từ 0 để thấy rõ biến động theo tuần (giá trị đỉnh vẫn có nhãn).
  const hi = Math.max(1, ...points.map((p) => p.value)), lo = Math.min(...points.map((p) => p.value));
  const pad = (hi - lo || hi) * 0.18;
  const min = lo - pad, span = hi + pad - min;
  const X = (i: number) => px + (i / Math.max(1, points.length - 1)) * (w - px * 2);
  const Y = (v: number) => pt + ih - ((v - min) / span) * ih;
  const path = points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" style={{ display: "block" }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={BASE} stopOpacity={0.32} />
          <stop offset="100%" stopColor={BASE} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={px} x2={w - px} y1={pt + ih - ih * f} y2={pt + ih - ih * f} stroke="rgba(20,22,43,0.07)" />)}
      <path d={`${path} L${X(points.length - 1)} ${pt + ih} L${X(0)} ${pt + ih} Z`} fill={`url(#${gid})`} />
      <path d={path} fill="none" stroke={BASE} strokeWidth={2.4} strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={X(i)} cy={Y(p.value)} r={3.2} fill={BASE} />
          {(i % 3 === 0 || i === points.length - 1) && <text x={X(i)} y={h - 10} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize={11} fill="var(--muted)">{p.label}</text>}
        </g>
      ))}
      <text x={X(points.length - 1)} y={Y(points[points.length - 1]!.value) - 9} textAnchor="end" fontSize={12} fontWeight={700} fill="var(--text)">{compact(points[points.length - 1]!.value)}</text>
    </svg>
  );
}

const PALETTE = ["#6d5efc", "#19c3b1", "#f59e0b", "#ef4444", "#3b82f6", "#ec4899", "#94a3b8"];

/** Đường xu hướng nhỏ để gắn vào thẻ số liệu. */
export function Sparkline({ points }: { points: { value: number }[] }) {
  const gid = useId();
  if (points.length < 2) return null;
  const w = 160, h = 34, p = 3;
  const vals = points.map((q) => q.value);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const X = (i: number) => p + (i / (points.length - 1)) * (w - p * 2);
  const Y = (v: number) => p + (h - p * 2) - ((v - lo) / span) * (h - p * 2);
  const line = points.map((q, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(q.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" aria-hidden style={{ display: "block" }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={BASE} stopOpacity={0.3} />
          <stop offset="100%" stopColor={BASE} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${X(points.length - 1)} ${h} L${X(0)} ${h} Z`} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke={BASE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={X(points.length - 1)} cy={Y(vals[vals.length - 1]!)} r={3} fill={BASE} />
    </svg>
  );
}

interface Slice { label: string; value: number }

/** Biểu đồ tròn rỗng giữa kèm chú giải có tỷ lệ (tối đa 6 phần, phần còn lại gộp thành "Khác"). */
function Donut({ slices, centerLabel }: { slices: Slice[]; centerLabel: string }) {
  const sorted = slices.filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, 6);
  const restSum = sorted.slice(6).reduce((a, s) => a + s.value, 0);
  const parts: Slice[] = restSum > 0 ? [...head, { label: "Khác", value: restSum }] : head;
  const total = parts.reduce((a, s) => a + s.value, 0);
  if (total <= 0) return null;
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className={styles.donut}>
      <svg viewBox="0 0 140 140" width="160" height="160" role="img" aria-label={centerLabel}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(20,22,43,0.07)" strokeWidth="20" />
        {parts.map((s, i) => {
          const len = (s.value / total) * C;
          const el = (
            <circle key={s.label} cx="70" cy="70" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="20"
              strokeDasharray={`${Math.max(0, len - (parts.length > 1 ? 1.5 : 0))} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />
          );
          acc += len;
          return el;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="13.5" fontWeight="750" fill="var(--text)">{compact(total)}</text>
        <text x="70" y="83" textAnchor="middle" fontSize="8.5" fill="var(--muted)">{centerLabel}</text>
      </svg>
      <ul className={styles.donutLegend}>
        {parts.map((s, i) => (
          <li key={s.label}>
            <i style={{ background: PALETTE[i % PALETTE.length] }} />
            <span data-i18n-skip={s.label === "Khác" ? undefined : ""}>{s.label}</span>
            <b>{`${Math.round((s.value / total) * 100)}%`}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

const two1 = (x: number): string => (Math.round(x * 10) / 10).toLocaleString("vi-VN");

/** Biểu đồ dựng từ các bảng số liệu có sẵn (tỷ trọng, xếp hạng) để trang nhìn trực quan hơn; số liệu y hệt bảng bên dưới. */
export function derivedCharts(blocks: Block[]): { id: string; title: string; node: React.ReactNode }[] {
  const out: { id: string; title: string; node: React.ReactNode }[] = [];
  for (const b of blocks) {
    if (b.type === "platforms") {
      out.push({ id: "d_platform_share", title: "Tỷ trọng tiếp cận theo nền tảng", node: <Donut slices={b.rows.map((r) => ({ label: r.platform, value: r.reach }))} centerLabel="Tiếp cận" /> });
      const er = b.rows.filter((r) => r.reach > 0);
      if (er.length > 1) out.push({ id: "d_platform_er", title: "Tỷ lệ tương tác theo nền tảng", node: <HBars rows={er.map((r) => ({ label: r.platform, value: r.engagement / r.reach, text: pct(r.engagement / r.reach, 1), tone: "base" as const }))} /> });
    } else if (b.type === "campaigns") {
      const rows = b.rows.slice(0, 8);
      out.push({ id: "d_campaign_spend", title: "Chi phí theo chiến dịch", node: <HBars rows={rows.map((r) => ({ label: r.name, value: r.spend, text: money(r.spend), tone: r.roas !== null && r.roas < 1 ? ("neg" as const) : ("base" as const) }))} /> });
      const withRoas = rows.filter((r) => r.roas !== null);
      if (withRoas.length > 1) out.push({ id: "d_campaign_roas", title: "Thu về trên mỗi đồng chi theo chiến dịch", node: <HBars rows={withRoas.map((r) => ({ label: r.name, value: r.roas as number, text: `${two1(r.roas as number)}×`, tone: (r.roas as number) < 1 ? ("neg" as const) : ("pos" as const) }))} /> });
    } else if (b.type === "sources") {
      out.push({ id: "d_source_share", title: "Tỷ trọng lượt truy cập theo nguồn", node: <Donut slices={b.rows.map((r) => ({ label: r.name, value: r.sessions }))} centerLabel="Lượt truy cập" /> });
    } else if (b.type === "pages") {
      out.push({ id: "d_pages", title: "Lượt truy cập theo trang", node: <HBars rows={b.rows.slice(0, 8).map((r) => ({ label: r.name, value: r.sessions, text: count(Math.round(r.sessions)), tone: "base" as const }))} /> });
    } else if (b.type === "queries") {
      out.push({ id: "d_queries", title: "Lượt nhấp theo từ khoá", node: <HBars rows={b.rows.slice(0, 8).map((r) => ({ label: r.name, value: r.clicks, text: count(Math.round(r.clicks)), tone: "base" as const }))} /> });
    } else if (b.type === "videos" && b.key === "top") {
      out.push({ id: "d_top_videos", title: "Lượt xem của video nổi bật", node: <HBars rows={b.items.slice(0, 8).map((v) => ({ label: v.title, value: v.views, text: compact(v.views), tone: "pos" as const }))} /> });
    }
  }
  return out;
}

/** Khối "đồ thị" (đường, cột) hiện ở phần Biểu đồ; phần còn lại (bảng, công cụ ước lượng) ở Chi tiết số liệu. */
export const isChartBlock = (b: Block): boolean => b.type === "line" || b.type === "bars" || b.type === "hbars";

/** Thẻ số liệu nào có đường xu hướng theo tuần đi kèm. */
export const SPARK_FOR: Record<string, string> = { ad_spend: "weekly_spend", web_sessions: "weekly_sessions", seo_clicks: "weekly_clicks", so_reach: "weekly_reach" };

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev) return <span className={profit.muted}>—</span>;
  const c = cur / prev - 1;
  return <span className={c > 0.005 ? profit.pos : c < -0.005 ? profit.neg : profit.muted}>{`${c > 0 ? "+" : c < 0 ? "-" : ""}${Math.round(Math.abs(c) * 100)}%`}</span>;
}

function PlatformsTable({ rows, days }: { rows: PlatformRow[]; days: number }) {
  return (
    <div className={profit.tableWrap}>
      <table className={profit.table}>
        <thead>
          <tr>
            <th>Nền tảng</th>
            <th className={profit.r}>Tiếp cận</th>
            <th className={profit.r}>So kỳ trước</th>
            <th className={profit.r}>Tỷ lệ tương tác</th>
            <th className={profit.r}>Người theo dõi mới</th>
            <th className={profit.r}>Số bài</th>
            <th className={profit.r}>Tiếp cận mỗi bài</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.platform}>
              <td data-i18n-skip><b>{p.platform}</b></td>
              <td className={profit.r}>{compact(p.reach)}</td>
              <td className={profit.r}><Delta cur={p.reach} prev={p.prevReach} /></td>
              <td className={profit.r}>{p.reach > 0 ? pct(p.engagement / p.reach, 1) : "—"}</td>
              <td className={profit.r}>{count(Math.round(p.followers))}</td>
              <td className={profit.r}>{p.posts ? count(Math.round(p.posts)) : "—"}</td>
              <td className={profit.r}>{p.posts > 0 ? compact(p.reach / p.posts) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={profit.small} style={{ marginTop: 8 }}>{`Số liệu ${count(days)} ngày gần nhất trong dữ liệu.`}</p>
    </div>
  );
}

const money = (x: number | null | undefined): string => (x === null || x === undefined ? "—" : `${compact(x)} đồng`);
const two = (x: number): string => (Math.round(x * 100) / 100).toLocaleString("vi-VN");

function Table({ head, children, note }: { head: { label: string; right?: boolean }[]; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className={profit.tableWrap}>
      <table className={profit.table}>
        <thead>
          <tr>{head.map((h) => <th key={h.label} className={h.right ? profit.r : undefined}>{h.label}</th>)}</tr>
        </thead>
        <tbody><PagedRows colSpan={head.length}>{children}</PagedRows></tbody>
      </table>
      {note && <p className={profit.small} style={{ marginTop: 8 }}>{note}</p>}
    </div>
  );
}

function CampaignsTable({ rows, days, minSpend }: { rows: CampaignRow[]; days: number; minSpend?: number }) {
  const bench = useAdBench((st) => st.bench);
  const hasRev = rows.some((r) => r.revenue !== null);
  const hasConv = rows.some((r) => r.conversions !== null);
  const hasCvr = rows.some((r) => r.cvr !== null);
  const hasVerdict = minSpend !== undefined && (hasRev || hasConv);
  // Số thấp hơn mức chuẩn thì tô đỏ để thấy ngay chỗ nào kéo hiệu quả xuống.
  const low = (v: number | null, ref: number) => (v !== null && v < ref ? profit.neg : "");
  return (
    <Table
      head={[{ label: "Chiến dịch" }, { label: "Chi phí", right: true }, { label: "So kỳ trước", right: true }, ...(hasRev ? [{ label: "Thu về trên mỗi đồng chi", right: true }] : []), ...(hasConv ? [{ label: "Chuyển đổi", right: true }, { label: "Chi phí mỗi chuyển đổi", right: true }] : []), { label: "Tỷ lệ nhấp", right: true }, ...(hasCvr ? [{ label: "Tỷ lệ chuyển đổi", right: true }] : []), ...(hasVerdict ? [{ label: "Đánh giá", right: true }] : [])]}
      note={<>{`Số liệu ${count(days)} ngày gần nhất trong dữ liệu.`}{hasVerdict && " "}{hasVerdict && "Số màu đỏ là thấp hơn mức chuẩn ở khung Đánh giá hiệu quả."}</>}
    >
      {rows.map((r) => (
        <tr key={`${r.platform}-${r.name}`}>
          <td data-i18n-skip><b>{r.name}</b>{r.platform && <span className={profit.muted}>{` · ${r.platform}`}</span>}</td>
          <td className={profit.r}>{money(r.spend)}</td>
          <td className={profit.r}><Delta cur={r.spend} prev={r.prevSpend} /></td>
          {hasRev && <td className={`${profit.r} ${r.roas !== null && r.roas < 1 ? profit.neg : ""}`}>{r.roas === null ? "—" : `${two(r.roas)}×`}</td>}
          {hasConv && <td className={profit.r}>{r.conversions === null ? "—" : count(Math.round(r.conversions))}</td>}
          {hasConv && <td className={profit.r}>{money(r.cpa)}</td>}
          <td className={`${profit.r} ${hasVerdict ? low(r.ctr, bench.ctr) : ""}`}>{r.ctr === null ? "—" : pct(r.ctr, 2)}</td>
          {hasCvr && <td className={`${profit.r} ${hasVerdict ? low(r.cvr, bench.cvr) : ""}`}>{r.cvr === null ? "—" : pct(r.cvr, 2)}</td>}
          {hasVerdict && <td className={profit.r}><VerdictBadge verdict={judge({ spend: r.spend, revenue: r.revenue, conversions: r.conversions, cvr: r.cvr, minSpend: minSpend as number }, bench).verdict} /></td>}
        </tr>
      ))}
    </Table>
  );
}

function SourcesTable({ rows, days }: { rows: SourceRow[]; days: number }) {
  const hasConv = rows.some((r) => r.conversions !== null);
  const hasRev = rows.some((r) => r.revenue !== null);
  return (
    <Table head={[{ label: "Nguồn" }, { label: "Lượt truy cập", right: true }, { label: "So kỳ trước", right: true }, ...(hasConv ? [{ label: "Chuyển đổi", right: true }, { label: "Tỷ lệ chuyển đổi", right: true }] : []), ...(hasRev ? [{ label: "Doanh thu", right: true }] : [])]} note={`Số liệu ${count(days)} ngày gần nhất trong dữ liệu.`}>
      {rows.map((r) => (
        <tr key={r.name}>
          <td data-i18n-skip><b>{r.name}</b></td>
          <td className={profit.r}>{count(Math.round(r.sessions))}</td>
          <td className={profit.r}><Delta cur={r.sessions} prev={r.prevSessions} /></td>
          {hasConv && <td className={profit.r}>{r.conversions === null ? "—" : count(Math.round(r.conversions))}</td>}
          {hasConv && <td className={profit.r}>{r.cr === null ? "—" : pct(r.cr, 2)}</td>}
          {hasRev && <td className={profit.r}>{money(r.revenue)}</td>}
        </tr>
      ))}
    </Table>
  );
}

function PagesTable({ rows, days }: { rows: PageRow[]; days: number }) {
  const hasCr = rows.some((r) => r.cr !== null);
  return (
    <Table head={[{ label: "Trang" }, { label: "Lượt truy cập", right: true }, { label: "Tỷ lệ thoát", right: true }, ...(hasCr ? [{ label: "Tỷ lệ chuyển đổi", right: true }] : [])]} note={`Số liệu ${count(days)} ngày gần nhất trong dữ liệu.`}>
      {rows.map((r) => (
        <tr key={r.name}>
          <td data-i18n-skip><span className={styles.vname} title={r.name}>{r.name}</span></td>
          <td className={profit.r}>{count(Math.round(r.sessions))}</td>
          <td className={profit.r}>{r.bounce === null ? "—" : pct(r.bounce, 0)}</td>
          {hasCr && <td className={profit.r}>{r.cr === null ? "—" : pct(r.cr, 2)}</td>}
        </tr>
      ))}
    </Table>
  );
}

function QueriesTable({ rows, days }: { rows: QueryRow[]; days: number }) {
  const hasPos = rows.some((r) => r.position !== null);
  return (
    <Table head={[{ label: "Từ khoá" }, { label: "Lượt nhấp", right: true }, { label: "So kỳ trước", right: true }, { label: "Lượt hiển thị", right: true }, { label: "Tỷ lệ nhấp", right: true }, ...(hasPos ? [{ label: "Vị trí", right: true }, { label: "Có thể thêm mỗi tháng", right: true }] : [])]} note={`Số liệu ${count(days)} ngày gần nhất trong dữ liệu. Cột "Có thể thêm mỗi tháng" là ước tính lượt nhấp nếu xử lý theo gợi ý.`}>
      {rows.map((r) => (
        <tr key={r.name}>
          <td data-i18n-skip><span className={styles.vname} title={r.name}>{r.name}</span></td>
          <td className={profit.r}>{count(Math.round(r.clicks))}</td>
          <td className={profit.r}><Delta cur={r.clicks} prev={r.prevClicks} /></td>
          <td className={profit.r}>{compact(r.impressions)}</td>
          <td className={profit.r}>{pct(r.ctr, 2)}</td>
          {hasPos && <td className={profit.r}>{r.position === null ? "—" : (Math.round(r.position * 10) / 10).toLocaleString("vi-VN")}</td>}
          {hasPos && <td className={`${profit.r} ${r.gain ? profit.pos : ""}`}>{r.gain ? `+${count(r.gain)}` : "—"}</td>}
        </tr>
      ))}
    </Table>
  );
}

export const BLOCK_TITLE: Record<string, string> = {
  recent_videos: "Lượt xem của các video gần đây",
  duration: "Lượt xem trung vị theo độ dài video",
  weekday_videos: "Lượt xem trung vị theo ngày đăng",
  weekday_reach: "Tiếp cận trung vị theo ngày trong tuần",
  weekly_reach: "Tiếp cận theo tuần",
  weekly_spend: "Chi phí quảng cáo theo tuần",
  weekly_sessions: "Lượt truy cập theo tuần",
  weekly_clicks: "Lượt nhấp từ Google theo tuần",
  campaigns: "Từng chiến dịch",
  sources: "Từng nguồn truy cập",
  pages: "Các trang nhiều truy cập",
  queries: "Từ khoá tìm kiếm",
  budget: "Ước lượng theo ngân sách",
  top: "Video nổi bật nhất",
  weak: "Video đang thấp hơn mức cũ",
  platforms: "Từng nền tảng",
};

export const blockKey = (b: Block): string => (b.type === "line" || b.type === "bars" || b.type === "hbars" || b.type === "videos" ? b.key : b.type);

export function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "bars":
      return <RecentBars points={block.points} baseline={block.baseline} />;
    case "line":
      return <WeeklyLine points={block.points} />;
    case "platforms":
      return <PlatformsTable rows={block.rows} days={block.days} />;
    case "campaigns":
      return <CampaignsTable rows={block.rows} days={block.days} minSpend={block.minSpend} />;
    case "ad_verdict":
      return null; // vẽ riêng ở đầu trang bằng AdVerdictCard
    case "ad_scale":
      return null; // vẽ riêng bằng AdScaleCard
    case "sources":
      return <SourcesTable rows={block.rows} days={block.days} />;
    case "pages":
      return <PagesTable rows={block.rows} days={block.days} />;
    case "queries":
      return <QueriesTable rows={block.rows} days={block.days} />;
    case "budget":
      return <BudgetEstimator metric={block.metric} models={block.models} />;
    case "hbars":
      return (
        <HBars
          userLabels={false}
          rows={block.rows.map((r) => ({
            label: block.key === "duration" ? (DURATION_AXIS[r.key] ?? r.key) : weekdayName(Number(r.key)),
            value: r.value,
            text: `${compact(r.value)} · ${count(r.n)}`,
            tone: r.best ? ("pos" as const) : ("base" as const),
          }))}
        />
      );
    case "videos":
      return (
        <div className={profit.tableWrap}>
          <table className={profit.table}>
            <thead>
              <tr><th>Video</th><th>Ngày đăng</th><th className={profit.r}>Lượt xem</th><th className={profit.r}>So với bình thường</th><th className={profit.r}>Tương tác</th></tr>
            </thead>
            <tbody>
              <PagedRows colSpan={5}>
              {block.items.map((v, i) => (
                <tr key={`${v.title}-${i}`}>
                  <td data-i18n-skip><span className={styles.vname} title={v.title}>{v.title}</span></td>
                  <td>{dayText(v.date)}</td>
                  <td className={profit.r}>{compact(v.views)}</td>
                  <td className={profit.r}><span style={{ color: v.index >= 1.5 ? GOOD : undefined }}>{`${v.index.toLocaleString("vi-VN")}×`}</span></td>
                  <td className={profit.r}>{v.er === null ? "—" : pct(v.er, 1)}</td>
                </tr>
              ))}
              </PagedRows>
            </tbody>
          </table>
        </div>
      );
  }
}
