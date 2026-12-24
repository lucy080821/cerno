import { adminFor } from "@/lib/server/admin/guard";
import { loadCatalog, loadQueries, loadRuns } from "@/lib/server/admin/sql";
import { findReport, reportDays, reportSql } from "@/lib/admin/reports";
import { can } from "@/lib/admin/roles";
import { Denied } from "@/components/admin/ui";
import { SqlWorkbench } from "@/components/admin/SqlWorkbench";

export const dynamic = "force-dynamic";

export default async function SqlPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("sql.run");
  if (!admin) return <Denied />;
  // Địa chỉ chỉ mang MÃ khối báo cáo, không mang câu SQL: không ai gửi link để cài sẵn câu lạ vào trình soạn được.
  const p = await searchParams;
  const block = findReport(String(p.report))?.blocks.find((b) => b.id === p.block);
  const initial = block ? { name: block.title, sql: reportSql(block, reportDays(p.days)) } : null;
  const [tables, queries, runs] = await Promise.all([loadCatalog(), loadQueries(), loadRuns(admin)]);
  return <SqlWorkbench initial={initial} tables={tables} queries={queries} runs={runs} userId={admin.userId} role={admin.role} isOwner={can(admin.role, "team.manage")} />;
}
