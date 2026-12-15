import type { AdminAlert } from "@/lib/admin/alerts";
import type { Overview } from "@/lib/admin/types";
import { PLAN_PRICE } from "@/lib/limits";
import { Alert, Kpi, PageHead, RangeChips, Section } from "./ui";
import { Area, Meter } from "./charts";
import { fmtBytes, fmtDelta, fmtNum, fmtUsd, fmtVnd, pct } from "@/lib/admin/format";
import s from "./admin.module.css";

function greeting(): string {
  const h = new Date(Date.now() + 7 * 3600_000).getUTCHours();
  return h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
}

export function OverviewView({ o, alerts, days, name, cap }: { o: Overview; alerts: AdminAlert[]; days: number; name: string; cap: number }) {
  const mrr = o.workspaces.paid * PLAN_PRICE.paidMonthlyVnd;
  return (
    <>
      <div className={s.top}>
        <PageHead hello={`${greeting()}, ${name}`} title="Tổng quan Cerno" sub="Sức khoẻ toàn doanh nghiệp trong một màn hình. Số liệu làm mới tối đa mỗi phút." />
        <RangeChips base="/admin" current={days} />
      </div>

      <Section title="Cần chú ý" hint={alerts.length ? `${alerts.length} mục` : "Mọi thứ ổn"}>
        <div className={s.alerts}>
          {alerts.length ? alerts.map((a, i) => <Alert key={i} tone={a.tone}>{a.text}</Alert>) : <Alert tone="ok">Không có cảnh báo nào.</Alert>}
        </div>
      </Section>

      <Section title="Doanh thu và gói">
        <div className={s.grid}>
          <Kpi label="Doanh thu 30 ngày" value={fmtVnd(o.revenue.last_30d)} delta={fmtDelta(o.revenue.last_30d, o.revenue.prev_30d)} note={`Tổng từ đầu: ${fmtVnd(o.revenue.total)}`} />
          <Kpi label="MRR (ước tính)" value={fmtVnd(mrr)} note={`${o.workspaces.paid} workspace Trả phí × ${fmtVnd(PLAN_PRICE.paidMonthlyVnd)}`} />
          <Kpi label="Workspace" value={fmtNum(o.workspaces.total)} note={`${o.workspaces.paid} Trả phí · ${o.workspaces.free} Miễn phí`} />
          <Kpi label="Chuyển đổi Free → Trả phí" value={`${pct(o.revenue.paying_workspaces, o.workspaces.total)}%`} note={`${o.revenue.paying_workspaces}/${o.workspaces.total} đã từng trả tiền`} />
        </div>
      </Section>

      <Section title="Người dùng và tăng trưởng">
        <div className={s.grid2}>
          <div className={s.card}>
            <h3>{`Đăng ký mới mỗi ngày (${days} ngày)`}</h3>
            <Area points={o.users.signups.map((p) => p.n)} labels={o.users.signups.map((p) => p.day.slice(5))} />
          </div>
          <div className={s.grid} style={{ gridTemplateColumns: "repeat(2, minmax(0,1fr))" }}>
            <Kpi label="Người dùng" value={fmtNum(o.users.total)} note={`+${o.users.new_7d} trong 7 ngày`} />
            <Kpi label="Hoạt động 7 ngày" value={fmtNum(o.users.active_7d)} note={`${pct(o.users.active_7d, o.users.total)}% tổng số`} />
            <Kpi label="Đã kết nối nền tảng" value={fmtNum(o.funnel.connected)} note={`${pct(o.funnel.connected, o.funnel.signed_up)}% workspace`} />
            <Kpi label="Đã đăng bài" value={fmtNum(o.funnel.published)} note={`${pct(o.funnel.published, o.funnel.signed_up)}% workspace`} />
          </div>
        </div>
      </Section>

      <Section title="Sử dụng sản phẩm">
        <div className={s.grid2}>
          <div className={s.card}>
            <h3>Bài đăng thành công mỗi ngày</h3>
            <Area points={o.usage.published_series.map((p) => p.n)} labels={o.usage.published_series.map((p) => p.day.slice(5))} />
          </div>
          <div className={s.grid} style={{ gridTemplateColumns: "repeat(2, minmax(0,1fr))" }}>
            <Kpi label="Video / ảnh" value={`${fmtNum(o.usage.videos)} / ${fmtNum(o.usage.images)}`} />
            <Kpi label="Bài đã đăng" value={fmtNum(o.usage.posts_by_status.published ?? 0)} note={`${o.usage.scheduled_upcoming} đang hẹn giờ`} />
            <Kpi label="Bài lỗi 7 ngày" value={fmtNum(o.usage.failed_7d)} tone={o.usage.failed_7d ? "warn" : undefined} />
            <Kpi label="Bài kẹt" value={fmtNum(o.usage.stuck)} tone={o.usage.stuck ? "down" : undefined} />
          </div>
        </div>
      </Section>

      <Section title="Hạ tầng và chi phí">
        <div className={s.grid}>
          <div className={s.card}>
            <div className={s.kpiLabel}><span>Storage Supabase</span><span>{pct(o.infra.bucket_bytes, cap)}%</span></div>
            <div className={s.kpiValue}>{fmtBytes(o.infra.bucket_bytes)}</div>
            <div style={{ margin: "10px 0 4px" }}><Meter value={o.infra.bucket_bytes} max={cap} /></div>
            <div className={s.kpiNote}>Trần {fmtBytes(cap)}</div>
          </div>
          <Kpi label="Chi phí AI tháng này" value={fmtUsd(o.ai.cost_micro_month)} note={`${fmtNum(o.ai.requests_month)} lượt · ${o.ai.users_month} người`} />
          <Kpi label="Cơ sở dữ liệu" value={fmtBytes(o.infra.db_bytes)} />
          <Kpi label="Kết nối bị thu hồi" value={fmtNum(o.infra.connections.reduce((a, c) => a + c.revoked, 0))} />
        </div>
      </Section>
    </>
  );
}
