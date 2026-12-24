import { notFound } from "next/navigation";
import { adminFor } from "@/lib/server/admin/guard";
import { loadReport } from "@/lib/server/admin/reports";
import { can } from "@/lib/admin/roles";
import { findReport, METRICS, REPORT_DAYS, REPORTS, reportDays } from "@/lib/admin/reports";
import { Denied, PageHead, RangeChips, Section, Tabs } from "@/components/admin/ui";
import { ReportBlockView } from "@/components/admin/ReportBlock";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("report.view");
  if (!admin) return <Denied />;
  const report = findReport((await params).id);
  if (!report) notFound();
  const days = reportDays((await searchParams).days);
  const data = await loadReport(report, days);
  const base = `/admin/reports/${report.id}`;
  const dictionary = report.id === "dictionary";
  return (
    <>
      <div className={s.top}>
        <PageHead title={report.title} sub={report.sub} />
        {dictionary ? null : <RangeChips base={base} current={days} options={REPORT_DAYS} />}
      </div>
      <Tabs current={`${base}?days=${days}`} items={REPORTS.map((r) => ({ href: `/admin/reports/${r.id}?days=${days}`, label: r.title }))} />
      {dictionary ? (
        <Section title="Chỉ số">
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead><tr><th>Chỉ số</th><th>Ý nghĩa</th><th>Cách tính</th><th>Xem ở</th></tr></thead>
              <tbody>
                {METRICS.map((m) => (
                  <tr key={m.name}><td><b>{m.name}</b></td><td>{m.means}</td><td>{m.how}</td><td><a className={s.textLink} href={`/admin/reports/${m.report}`}>{findReport(m.report)!.title}</a></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}
      {report.blocks.map((b, i) => (
        <ReportBlockView key={b.id} block={b} rows={data[i] ?? null} sqlHref={can(admin.role, "sql.run") ? `/admin/sql?report=${report.id}&block=${b.id}&days=${days}` : null} />
      ))}
    </>
  );
}
