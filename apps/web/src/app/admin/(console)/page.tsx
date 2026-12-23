import { redirect } from "next/navigation";
import { adminFor } from "@/lib/server/admin/guard";
import { daysParam, overviewWithAlerts, storageCapBytes } from "@/lib/server/admin/page";
import { Denied, NoData } from "@/components/admin/ui";
import { OverviewView } from "@/components/admin/OverviewView";

export const dynamic = "force-dynamic";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("view");
  if (!admin && (await adminFor("sql.run"))) redirect("/admin/sql");
  if (!admin) return <Denied />;
  const days = daysParam((await searchParams).days);
  const d = await overviewWithAlerts(days);
  if (!d) return <NoData />;
  return <OverviewView o={d.o} alerts={d.alerts} days={days} name={admin.name} cap={storageCapBytes()} />;
}
