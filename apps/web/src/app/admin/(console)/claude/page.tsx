import { adminFor } from "@/lib/server/admin/guard";
import { daysParam, overviewWithAlerts } from "@/lib/server/admin/page";
import { loadAiUsage } from "@/lib/server/admin/data";
import { quotaLimits } from "@/lib/server/ai/quota";
import { Denied, Kpi, NoData, PageHead, RangeChips, Section } from "@/components/admin/ui";
import { Area, Meter } from "@/components/admin/charts";
import type { AiUsageTotal } from "@/lib/admin/ai-usage";
import { fmtNum, fmtUsd, pct } from "@/lib/admin/format";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

function UsageTable({ head, rows }: { head: string; rows: (AiUsageTotal & { label: string })[] }) {
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead><tr><th>{head}</th><th className={s.num}>Lượt</th><th className={s.num}>Token vào</th><th className={s.num}>Token ra</th><th className={s.num}>Chi phí</th></tr></thead>
        <tbody>
          {rows.length ? rows.map((r) => (
            <tr key={r.key}><td data-i18n-skip>{r.label}</td><td className={s.num}>{fmtNum(r.requests)}</td><td className={s.num}>{fmtNum(r.input)}</td><td className={s.num}>{fmtNum(r.output)}</td><td className={s.num}>{fmtUsd(r.cost)}</td></tr>
          )) : <tr><td colSpan={5} className={s.empty}>Chưa có lượt dùng Claude trong kỳ này</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default async function ClaudePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await adminFor("claude.view"))) return <Denied />;
  const days = daysParam((await searchParams).days);
  const [d, { cerno: u, own, emails }] = await Promise.all([overviewWithAlerts(days), loadAiUsage(days)]);
  if (!d) return <NoData />;
  const month = d.o.ai.cost_micro_month;
  const budget = quotaLimits().budgetMicro;
  const labels = u?.days.map((x) => x.key.slice(5));
  return (
    <>
      <div className={s.top}>
        <PageHead title="Claude API" sub="Mức dùng Claude bằng key của Cerno. Chi phí là số Cerno tự tính từ token, hoá đơn thật xem ở Claude Console." />
        <RangeChips base="/admin/claude" current={days} />
      </div>
      <div className={s.card}>
        <h3>Chi phí AI tháng này</h3>
        <div className={s.kpiValue}>{fmtUsd(month)}</div>
        <div style={{ margin: "12px 0 6px" }}><Meter value={month} max={budget} /></div>
        <div className={s.kpiNote}>{`${pct(month, budget)}% ngân sách ${fmtUsd(budget)}. Chạm trần thì Claude tự dừng tới đầu tháng sau.`}</div>
      </div>
      {!u ? (
        <div className={s.card}><h3>Không đọc được mức dùng Claude</h3><p className={s.hint}>Tải lại trang để thử lại.</p></div>
      ) : (
        <>
          <div className={s.grid}>
            <Kpi label="Chi phí trong kỳ" value={fmtUsd(u.total.cost)} />
            <Kpi label="Lượt dùng Claude" value={fmtNum(u.total.requests)} />
            <Kpi label="Token vào" value={fmtNum(u.total.input)} />
            <Kpi label="Token ra" value={fmtNum(u.total.output)} />
            <Kpi label="Người dùng Claude" value={fmtNum(u.users.length)} />
            <Kpi label="Chi phí trung bình mỗi lượt" value={u.total.requests ? fmtUsd(u.total.cost / u.total.requests) : "—"} />
          </div>
          <div className={s.grid2}>
            <Section title={`Chi phí mỗi ngày (${days} ngày)`}><div className={s.card}><Area points={u.days.map((x) => x.cost)} labels={labels} format={fmtUsd} /></div></Section>
            <Section title="Lượt dùng mỗi ngày"><div className={s.card}><Area points={u.days.map((x) => x.requests)} labels={labels} /></div></Section>
          </div>
          <Section title="Theo người dùng" hint="20 người tốn nhất trong kỳ">
            <UsageTable head="Email" rows={u.users.slice(0, 20).map((x) => ({ ...x, label: emails.get(x.key) ?? x.key }))} />
          </Section>
          <Section title="Theo ngày" hint="Chỉ hiện ngày có dùng, giờ Việt Nam">
            <UsageTable head="Ngày" rows={u.days.filter((x) => x.requests || x.cost).reverse().map((x) => ({ ...x, label: x.key }))} />
          </Section>
        </>
      )}
      <Section title="Key Claude riêng của người dùng" hint="Người dùng tự trả tiền, không tính vào ngân sách trên. Ghi từ 22/12/2026.">
        {own ? (
          <UsageTable head="Email và model" rows={own.users.slice(0, 20).map((x) => {
            const [id, model] = x.key.split(" ");
            return { ...x, label: `${emails.get(id!) ?? id} · ${model}` };
          })} />
        ) : <div className={s.card}><h3>Không đọc được mức dùng Claude</h3><p className={s.hint}>Tải lại trang để thử lại.</p></div>}
      </Section>
    </>
  );
}
