import { adminFor } from "@/lib/server/admin/guard";
import { daysParam, overviewWithAlerts } from "@/lib/server/admin/page";
import { Denied, Kpi, NoData, PageHead, RangeChips, Section } from "@/components/admin/ui";
import { Area } from "@/components/admin/charts";
import { fmtDateTime, fmtNum, pct } from "@/lib/admin/format";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";
const STATUS: Record<string, string> = { draft: "Nháp", scheduled: "Đã hẹn", publishing: "Đang đăng", processing: "Đang xử lý", published: "Đã đăng", failed: "Lỗi", canceled: "Đã huỷ" };

export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await adminFor("usage.view"))) return <Denied />;
  const days = daysParam((await searchParams).days);
  const d = await overviewWithAlerts(days);
  if (!d) return <NoData />;
  const u = d.o.usage;
  const done = (u.posts_by_status.published ?? 0) + (u.posts_by_status.failed ?? 0);
  return (
    <>
      <div className={s.top}>
        <PageHead title="Sử dụng sản phẩm" sub="Tải lên, đăng bài, độ tin cậy từng nền tảng và mức dùng AI." />
        <RangeChips base="/admin/usage" current={days} />
      </div>
      <div className={s.grid}>
        <Kpi label="Video" value={fmtNum(u.videos)} />
        <Kpi label="Ảnh" value={fmtNum(u.images)} />
        <Kpi label="Tổng bài" value={fmtNum(u.posts)} />
        <Kpi label="Tỉ lệ đăng thành công" value={done ? `${pct(u.posts_by_status.published ?? 0, done)}%` : "—"} note="Đã đăng / (đã đăng + lỗi)" />
        <Kpi label="Đang hẹn giờ" value={fmtNum(u.scheduled_upcoming)} />
        <Kpi label="Quá giờ chưa đăng" value={fmtNum(u.overdue)} tone={u.overdue ? "down" : undefined} />
        <Kpi label="Kẹt > 3 giờ" value={fmtNum(u.stuck)} tone={u.stuck ? "down" : undefined} />
        <Kpi label="Video đã được AI đọc" value={fmtNum(u.ai_analyzed)} />
      </div>
      <div className={s.grid2}>
        <Section title={`Tải lên mỗi ngày (${days} ngày)`}><div className={s.card}><Area points={u.uploads.map((p) => p.n)} labels={u.uploads.map((p) => p.day.slice(5))} /></div></Section>
        <Section title="Bài đăng thành công mỗi ngày"><div className={s.card}><Area points={u.published_series.map((p) => p.n)} labels={u.published_series.map((p) => p.day.slice(5))} /></div></Section>
      </div>
      <div className={s.grid2}>
        <Section title="Theo nền tảng">
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Nền tảng</th><th className={s.num}>Tổng</th><th className={s.num}>Đã đăng</th><th className={s.num}>Lỗi</th></tr></thead>
              <tbody>
                {u.posts_by_platform.length ? u.posts_by_platform.map((p) => (
                  <tr key={p.platform}><td>{p.platform}</td><td className={s.num}>{p.total}</td><td className={s.num}>{p.published}</td><td className={`${s.num} ${p.failed ? s.down : ""}`}>{p.failed}</td></tr>
                )) : <tr><td colSpan={4} className={s.empty}>Chưa có bài</td></tr>}
              </tbody>
            </table>
          </div>
        </Section>
        <Section title="Theo trạng thái">
          <div className={s.card}>
            <div className={s.rows}>
              {Object.entries(u.posts_by_status).map(([k, n]) => (
                <div key={k} className={s.row} style={{ gridTemplateColumns: "110px 1fr 50px" }}>
                  <span>{STATUS[k] ?? k}</span>
                  <div className={s.meter}><div style={{ width: `${pct(n, u.posts)}%` }} /></div>
                  <b>{n}</b>
                </div>
              ))}
            </div>
          </div>
        </Section>
      </div>
      <Section title="Lỗi đăng bài gần nhất">
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr><th>Thời gian</th><th>Nền tảng</th><th>Lỗi</th></tr></thead>
            <tbody>
              {u.recent_failures.length ? u.recent_failures.map((f, i) => (
                <tr key={i}><td className={s.muted}>{fmtDateTime(f.at)}</td><td>{f.platform}</td><td>{f.error || "—"}</td></tr>
              )) : <tr><td colSpan={3} className={s.empty}>Không có lỗi</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
