import Link from "next/link";
import { adminFor } from "@/lib/server/admin/guard";
import { can } from "@/lib/admin/roles";
import { daysParam, overviewWithAlerts } from "@/lib/server/admin/page";
import { loadUsers } from "@/lib/server/admin/data";
import { Denied, Kpi, NoData, PageHead, RangeChips, Section } from "@/components/admin/ui";
import { Area } from "@/components/admin/charts";
import { cleanSource } from "@/lib/auth/source";
import { fmtDateTime, fmtNum, pct } from "@/lib/admin/format";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("users.view");
  if (!admin) return <Denied />;
  const days = daysParam((await searchParams).days);
  const [d, users] = await Promise.all([overviewWithAlerts(days), loadUsers()]);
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
      <Section title="Người đã đăng ký" hint="100 người mới nhất, giờ Việt Nam">
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr><th>Email</th><th>Tên</th><th>Đăng ký lúc</th><th>Đăng nhập gần nhất</th><th>Cách đăng nhập</th><th>Nguồn truy cập</th><th>Workspace</th></tr></thead>
            <tbody>
              {users?.length ? users.map((u) => {
                const source = cleanSource(typeof u.user_metadata.signup_source === "string" ? u.user_metadata.signup_source : null);
                const provider = u.app_metadata.provider;
                return (
                  <tr key={u.id}>
                    <td data-i18n-skip><b>{u.email ?? "—"}</b></td>
                    <td data-i18n-skip>{String(u.user_metadata.full_name ?? u.user_metadata.name ?? "—")}</td>
                    <td className={s.muted}>{fmtDateTime(u.created_at)}</td>
                    <td className={s.muted}>{u.last_sign_in_at ? fmtDateTime(u.last_sign_in_at) : "Chưa xác nhận email"}</td>
                    <td>{provider === "google" ? "Google" : provider === "email" ? "Mã email" : (provider ?? "—")}</td>
                    <td>{!source ? "—" : source === "direct" ? "Vào thẳng" : source}</td>
                    <td>{u.email && can(admin, "workspaces.view") ? <Link style={{ textDecoration: "underline" }} href={`/admin/workspaces?q=${encodeURIComponent(u.email)}`}>Xem gói và mức dùng</Link> : "—"}</td>
                  </tr>
                );
              }) : <tr><td colSpan={7} className={s.empty}>{users ? "Chưa có người dùng" : "Không đọc được danh sách người dùng"}</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
