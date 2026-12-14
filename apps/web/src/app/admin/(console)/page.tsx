import { adminFor } from "@/lib/server/admin/guard";
import { daysParam, overviewWithAlerts, storageCapBytes } from "@/lib/server/admin/page";
import { Denied, NoData } from "@/components/admin/ui";
import { OverviewView } from "@/components/admin/OverviewView";

export const dynamic = "force-dynamic";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("view");
  if (!admin) return <Denied />;
  const days = daysParam((await searchParams).days);
  const d = await overviewWithAlerts(days);
  if (!d) return <NoData />;
  return <OverviewView o={d.o} alerts={d.alerts} days={days} name={admin.email.split("@")[0] ?? ""} cap={storageCapBytes()} />;
}
