import { adminFor } from "@/lib/server/admin/guard";
import { overviewWithAlerts, storageCapBytes } from "@/lib/server/admin/page";
import { PLAN_LIMITS } from "@/lib/limits";
import { Denied, Kpi, NoData, PageHead, Section } from "@/components/admin/ui";
import { Meter } from "@/components/admin/charts";
import { fmtBytes, fmtNum, fmtUsd, pct } from "@/lib/admin/format";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

export default async function InfraPage() {
  if (!(await adminFor("infra.view"))) return <Denied />;
  const d = await overviewWithAlerts(30);
  if (!d) return <NoData />;
  const { o } = d;
  const cap = storageCapBytes();
  const budget = Number(process.env.AI_MONTHLY_BUDGET_USD) || 0;
  const promised = o.workspaces.free * PLAN_LIMITS.free.storageBytes;
  const promisedPaid = o.workspaces.paid * PLAN_LIMITS.paid.storageBytes;
  return (
    <>
      <PageHead title="Hạ tầng và chi phí" sub="Dung lượng Supabase so với trần gói, chi phí AI và sức khoẻ các kết nối nền tảng." />
      <div className={s.grid2}>
        <div className={s.card}>
          <h3>Storage bucket social-videos</h3>
          <div className={s.kpiValue}>{fmtBytes(o.infra.bucket_bytes)} <span className={s.muted} style={{ fontSize: 14 }}>/ {fmtBytes(cap)}</span></div>
          <div style={{ margin: "12px 0 6px" }}><Meter value={o.infra.bucket_bytes} max={cap} /></div>
          <div className={s.kpiNote}>{pct(o.infra.bucket_bytes, cap)}% trần · {fmtNum(o.infra.bucket_objects)} file. Đặt SUPABASE_STORAGE_CAP_GB khi nâng gói Supabase.</div>
          <div className={s.kpiNote}>Cam kết nếu ai cũng dùng hết: gói Miễn phí {fmtBytes(promised)}, gói Trả phí {fmtBytes(promisedPaid)} ({o.workspaces.paid} workspace × {fmtBytes(PLAN_LIMITS.paid.storageBytes)}).</div>
        </div>
        <div className={s.card}>
          <h3>Chi phí AI tháng này</h3>
          <div className={s.kpiValue}>{fmtUsd(o.ai.cost_micro_month)}{budget ? <span className={s.muted} style={{ fontSize: 14 }}> / ${budget}</span> : null}</div>
          {budget ? <div style={{ margin: "12px 0 6px" }}><Meter value={o.ai.cost_micro_month / 1_000_000} max={budget} /></div> : null}
          <div className={s.kpiNote}>{fmtNum(o.ai.requests_month)} lượt · {o.ai.users_month} người · tổng từ đầu {fmtUsd(o.ai.cost_micro_total)}</div>
          {!budget ? <div className={s.kpiNote}>Chưa đặt AI_MONTHLY_BUDGET_USD nên không có cảnh báo ngân sách.</div> : null}
        </div>
      </div>
      <div className={s.grid}>
        <Kpi label="Dung lượng media (tính theo gói)" value={fmtBytes(o.infra.media_bytes)} note="size + bản phụ đề" />
        <Kpi label="Cơ sở dữ liệu" value={fmtBytes(o.infra.db_bytes)} note="Gói Free Supabase: 500 MB" />
        <Kpi label="Thông báo lỗi 7 ngày" value={fmtNum(o.infra.notify_failed_7d)} tone={o.infra.notify_failed_7d ? "warn" : undefined} />
      </div>
      <div className={s.grid2}>
        <Section title="AI theo nhà cung cấp (tháng này)">
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Nhà cung cấp</th><th className={s.num}>Lượt</th><th className={s.num}>Chi phí</th></tr></thead>
              <tbody>
                {o.ai.by_provider.length ? o.ai.by_provider.map((p) => <tr key={p.provider}><td>{p.provider}</td><td className={s.num}>{fmtNum(p.requests)}</td><td className={s.num}>{fmtUsd(p.cost_micro)}</td></tr>)
                  : <tr><td colSpan={3} className={s.empty}>Chưa dùng AI tháng này</td></tr>}
              </tbody>
            </table>
          </div>
        </Section>
        <Section title="Kết nối nền tảng">
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Nền tảng</th><th className={s.num}>Hoạt động</th><th className={s.num}>Thu hồi</th><th className={s.num}>Có lỗi</th></tr></thead>
              <tbody>
                {o.infra.connections.length ? o.infra.connections.map((c) => (
                  <tr key={c.provider}><td>{c.provider}</td><td className={s.num}>{c.active}</td><td className={`${s.num} ${c.revoked ? s.warnText : ""}`}>{c.revoked}</td><td className={s.num}>{c.error}</td></tr>
                )) : <tr><td colSpan={4} className={s.empty}>Chưa có kết nối</td></tr>}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
      <Section title="Workspace dùng nhiều dung lượng nhất">
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr><th>Workspace</th><th>Gói</th><th className={s.num}>Video/ảnh</th><th className={s.num}>Dung lượng</th></tr></thead>
            <tbody>
              {o.top_workspaces.map((w) => (
                <tr key={w.id}><td>{w.name}</td><td>{w.plan === "paid" ? "Trả phí" : "Miễn phí"}</td><td className={s.num}>{w.videos}</td><td className={s.num}>{fmtBytes(w.bytes)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
