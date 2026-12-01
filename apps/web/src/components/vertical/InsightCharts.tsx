import { HBars } from "@/components/profit/charts";
import { compact, count, dayText, pct } from "@/components/profit/format";
import profit from "@/components/profit/profit.module.css";
import type { Block, PlatformRow } from "@/lib/verticals/insights";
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
  const w = 640, h = 200, pt = 16, pb = 30, px = 12, ih = h - pt - pb;
  const max = Math.max(1, ...points.map((p) => p.value));
  const X = (i: number) => px + (i / Math.max(1, points.length - 1)) * (w - px * 2);
  const Y = (v: number) => pt + ih - (v / max) * ih;
  const path = points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" style={{ display: "block" }}>
      <path d={`${path} L${X(points.length - 1)} ${pt + ih} L${X(0)} ${pt + ih} Z`} fill={BASE} opacity={0.1} />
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

export const BLOCK_TITLE: Record<string, string> = {
  recent_videos: "Lượt xem của các video gần đây",
  duration: "Lượt xem trung vị theo độ dài video",
  weekday_videos: "Lượt xem trung vị theo ngày đăng",
  weekday_reach: "Tiếp cận trung vị theo ngày trong tuần",
  weekly_reach: "Tiếp cận theo tuần",
  top: "Video nổi bật nhất",
  weak: "Video đang thấp hơn mức cũ",
  platforms: "Từng nền tảng",
};

export const blockKey = (b: Block): string => (b.type === "platforms" ? "platforms" : b.key);

export function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "bars":
      return <RecentBars points={block.points} baseline={block.baseline} />;
    case "line":
      return <WeeklyLine points={block.points} />;
    case "platforms":
      return <PlatformsTable rows={block.rows} days={block.days} />;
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
              {block.items.map((v, i) => (
                <tr key={`${v.title}-${i}`}>
                  <td data-i18n-skip><span className={styles.vname} title={v.title}>{v.title}</span></td>
                  <td>{dayText(v.date)}</td>
                  <td className={profit.r}>{compact(v.views)}</td>
                  <td className={profit.r}><span style={{ color: v.index >= 1.5 ? GOOD : undefined }}>{`${v.index.toLocaleString("vi-VN")}×`}</span></td>
                  <td className={profit.r}>{v.er === null ? "—" : pct(v.er, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}
