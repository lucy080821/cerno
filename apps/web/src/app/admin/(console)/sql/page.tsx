import { adminFor } from "@/lib/server/admin/guard";
import { loadCatalog, loadQueries, loadRuns } from "@/lib/server/admin/sql";
import { can } from "@/lib/admin/roles";
import { Denied } from "@/components/admin/ui";
import { SqlWorkbench } from "@/components/admin/SqlWorkbench";

export const dynamic = "force-dynamic";

export default async function SqlPage() {
  const admin = await adminFor("sql.run");
  if (!admin) return <Denied />;
  const [tables, queries, runs] = await Promise.all([loadCatalog(), loadQueries(), loadRuns(admin)]);
  return <SqlWorkbench tables={tables} queries={queries} runs={runs} userId={admin.userId} role={admin.role} isOwner={can(admin.role, "team.manage")} />;
}
