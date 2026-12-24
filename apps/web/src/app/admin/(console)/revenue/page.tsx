import { adminFor } from "@/lib/server/admin/guard";
import { overviewWithAlerts } from "@/lib/server/admin/page";
import { PLAN_PRICE } from "@/lib/limits";
import { Denied, Kpi, NoData, PageHead, Section } from "@/components/admin/ui";
import { Bars } from "@/components/admin/charts";
import { fmtDateTime, fmtDelta, fmtNum, fmtVnd, pct } from "@/lib/admin/format";
import { trialDaysLeft } from "@/lib/admin/trial";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

export default async function RevenuePage() {
  if (!(await adminFor("revenue.view"))) return <Denied />;
  const d = await overviewWithAlerts(30);
  if (!d) return <NoData />;
  const { o, trial } = d;
  const w = o.workspaces;
  const left = trialDaysLeft(trial);
  const arpu = o.revenue.paying_workspaces ? o.revenue.total / o.revenue.paying_workspaces : 0;
  return (
    <>
      <PageHead title="Doanh thu và gói" sub={`Giá hiện tại ${fmtVnd(PLAN_PRICE.paidMonthlyVnd)}/tháng/workspace. Doanh thu tính từ đơn PayOS đã thanh toán.`} />
      {left !== null ? (
        <div className={s.alert}><i /><div>{`Đang có đợt dùng thử mọi workspace (còn ${left} ngày): người dùng chưa cần trả tiền. Chỉnh ở Cài đặt → Dùng thử.`}</div></div>
      ) : null}
      <Section title="Doanh thu">
        <div className={s.grid}>
          <Kpi label="Tổng doanh thu" value={fmtVnd(o.revenue.total)} note={`${fmtNum(o.revenue.paid_orders)} đơn đã thanh toán`} />
          <Kpi label="30 ngày qua" value={fmtVnd(o.revenue.last_30d)} delta={fmtDelta(o.revenue.last_30d, o.revenue.prev_30d)} note={`30 ngày trước đó: ${fmtVnd(o.revenue.prev_30d)}`} />
          <Kpi label="MRR (ước tính)" value={fmtVnd(w.paid * PLAN_PRICE.paidMonthlyVnd)} note="Workspace Trả phí còn hạn × giá tháng" />
          <Kpi label="ARR (ước tính)" value={fmtVnd(w.paid * PLAN_PRICE.paidMonthlyVnd * 12)} />
          <Kpi label="Doanh thu / khách trả tiền" value={fmtVnd(arpu)} note={`${o.revenue.paying_workspaces} khách đã trả`} />
          <Kpi label="Đơn chờ thanh toán" value={fmtNum(o.revenue.pending_orders)} note="Tạo trong 2 ngày qua" />
        </div>
      </Section>
      <Section title="Gói và giữ chân">
        <div className={s.grid}>
          <Kpi label="Trả phí (còn hạn)" value={fmtNum(w.paid)} note={w.paid_never_expire ? `${w.paid_never_expire} cái không hết hạn (nâng thủ công)` : undefined} />
          <Kpi label="Miễn phí" value={fmtNum(w.free)} />
          <Kpi label="Hết hạn trong 7 ngày" value={fmtNum(w.expiring_7d)} tone={w.expiring_7d ? "warn" : undefined} />
          <Kpi label="Đã hết hạn" value={fmtNum(w.expired)} note="Chờ cron hạ về Miễn phí" />
          <Kpi label="Chuyển đổi" value={`${pct(o.revenue.paying_workspaces, w.total)}%`} note="Workspace đã từng trả tiền" />
          <Kpi label="Gia hạn lần 2+" value={`${pct(o.revenue.repeat_workspaces, o.revenue.paying_workspaces)}%`} note={`${o.revenue.repeat_workspaces} khách trả từ 2 lần`} />
        </div>
      </Section>
      <div className={s.grid2}>
        <Section title="Doanh thu theo tháng (12 tháng)">
          <div className={s.card}><Bars items={o.revenue.by_month.map((m) => ({ label: m.month, value: m.amount }))} format={fmtVnd} /></div>
        </Section>
        <Section title="Giao dịch gần nhất">
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Thời gian</th><th>Workspace</th><th className={s.num}>Số tiền</th><th>Trạng thái</th></tr></thead>
              <tbody>
                {o.revenue.recent.length ? o.revenue.recent.map((p) => (
                  <tr key={p.order_code}>
                    <td className={s.muted}>{fmtDateTime(p.at)}</td>
                    <td>{p.workspace ?? "—"}</td>
                    <td className={s.num}>{fmtVnd(p.amount)}</td>
                    <td><span className={`${s.pill} ${p.status === "paid" ? s.pillOk : s.pillWarn}`}>{p.status === "paid" ? "Đã trả" : p.status}</span></td>
                  </tr>
                )) : <tr><td colSpan={4} className={s.empty}>Chưa có giao dịch</td></tr>}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
    </>
  );
}
