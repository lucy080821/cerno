import { adminFor } from "@/lib/server/admin/guard";
import { daysParam, overviewWithAlerts } from "@/lib/server/admin/page";
import { Denied, Kpi, NoData, PageHead, RangeChips, Section } from "@/components/admin/ui";
import { Area } from "@/components/admin/charts";
import { fmtNum, pct } from "@/lib/admin/format";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await adminFor("view"))) return <Denied />;
  const days = daysParam((await searchParams).days);
  const d = await overviewWithAlerts(days);
  if (!d) return <NoData />;
  const { o } = d;
  const f = o.funnel;
  const steps = [
    { label: "Đăng ký (có workspace)", n: f.signed_up },
    { label: "Kết nối ≥ 1 nền tảng", n: f.connected },
    { label: "Tải lên ≥ 1 video/ảnh", n: f.uploaded },
    { label: "Soạn ≥ 1 bài", n: f.composed },
    { label: "Đăng thành công ≥ 1 bài", n: f.published },
    { label: "Đã trả tiền", n: f.paid_ever },
  ];
  return (
    <>
      <div className={s.top}>
        <PageHead title="Người dùng và tăng trưởng" sub="Hoạt động tính theo lần đăng nhập gần nhất." />
        <RangeChips base="/admin/users" current={days} />
      </div>
      <div className={s.grid}>
        <Kpi label="Tổng người dùng" value={fmtNum(o.users.total)} />
        <Kpi label="Mới 7 ngày" value={fmtNum(o.users.new_7d)} />
        <Kpi label="Mới 30 ngày" value={fmtNum(o.users.new_30d)} />
        <Kpi label="DAU (24 giờ)" value={fmtNum(o.users.active_1d)} />
        <Kpi label="WAU (7 ngày)" value={fmtNum(o.users.active_7d)} note={`${pct(o.users.active_7d, o.users.total)}% tổng`} />
        <Kpi label="MAU (30 ngày)" value={fmtNum(o.users.active_30d)} note={`${pct(o.users.active_30d, o.users.total)}% tổng`} />
        <Kpi label="Stickiness DAU/MAU" value={`${pct(o.users.active_1d, o.users.active_30d)}%`} />
      </div>
      <div className={s.grid2}>
        <Section title={`Đăng ký mới mỗi ngày (${days} ngày)`}>
          <div className={s.card}><Area points={o.users.signups.map((p) => p.n)} labels={o.users.signups.map((p) => p.day.slice(5))} /></div>
        </Section>
        <Section title="Phễu kích hoạt" hint="Theo workspace">
          <div className={s.card}>
            <div className={s.rows}>
              {steps.map((st) => (
                <div key={st.label} className={s.row} style={{ gridTemplateColumns: "180px 1fr 70px" }}>
                  <span>{st.label}</span>
                  <div className={s.meter}><div style={{ width: `${pct(st.n, steps[0]!.n)}%` }} /></div>
                  <b>{st.n} · {pct(st.n, steps[0]!.n)}%</b>
                </div>
              ))}
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}
