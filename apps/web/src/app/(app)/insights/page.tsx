import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { InsightsView } from "@/components/vertical/InsightsView";
import { INSIGHT_COPY, isInsightVertical } from "@/components/vertical/insight-copy";
import { insightsSupported } from "@/lib/verticals/insights";
import { isVerticalId } from "@/lib/verticals/registry";
import { AppShell } from "../AppShell";

export const dynamic = "force-dynamic";

/** Trang Phân tích riêng của từng subdomain: kênh (social), chi tiêu quảng cáo (ad), website và SEO (digital). Bán hàng có các trang lãi lỗ riêng. */
export default async function InsightsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const h = (await headers()).get("x-vertical");
  if (!isVerticalId(h) || !insightsSupported(h) || !isInsightVertical(h)) notFound();
  const copy = INSIGHT_COPY[h];
  const userName = (user.user_metadata?.full_name as string | undefined) ?? user.email ?? "";
  return (
    <AppShell userName={userName} title={copy.title} desc={copy.desc}>
      <InsightsView vertical={h} />
    </AppShell>
  );
}
