import { redirect } from "next/navigation";
import { adminFor, getAdminState } from "@/lib/server/admin/guard";
import { ADMIN_NAV } from "@/lib/admin/nav";
import { can } from "@/lib/admin/roles";
import { daysParam, overviewWithAlerts, storageCapBytes } from "@/lib/server/admin/page";
import { Denied, NoData } from "@/components/admin/ui";
import { OverviewView } from "@/components/admin/OverviewView";

export const dynamic = "force-dynamic";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("overview.view");
  if (!admin) {
    const st = await getAdminState();
    const first = st.status === "ok" ? ADMIN_NAV.flatMap((g) => g.items).find((i) => can(st, i.perm)) : undefined;
    if (first) redirect(first.href);
    return <Denied />;
  }
  const days = daysParam((await searchParams).days);
  const d = await overviewWithAlerts(days);
  if (!d) return <NoData />;
  return <OverviewView o={d.o} alerts={d.alerts} days={days} name={admin.name} cap={storageCapBytes()} />;
}
