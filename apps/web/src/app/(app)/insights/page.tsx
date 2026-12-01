import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { InsightsView } from "@/components/vertical/InsightsView";
import { insightsSupported } from "@/lib/verticals/insights";
import { isVerticalId } from "@/lib/verticals/registry";
import { AppShell } from "../AppShell";

export const dynamic = "force-dynamic";

/** Phân tích kênh: chỉ có ở subdomain mạng xã hội (các subdomain khác chưa có phân tích riêng). */
export default async function InsightsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const h = (await headers()).get("x-vertical");
  if (!isVerticalId(h) || !insightsSupported(h)) notFound();
  const userName = (user.user_metadata?.full_name as string | undefined) ?? user.email ?? "";
  return (
    <AppShell userName={userName} title="Phân tích kênh" desc="Điều đáng biết từ số liệu kênh của bạn: xu hướng, nội dung nào hiệu quả, nên đăng khi nào, kèm việc nên thử.">
      <InsightsView />
    </AppShell>
  );
}
