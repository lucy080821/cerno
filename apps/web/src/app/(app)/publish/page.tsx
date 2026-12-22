import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { PublishView } from "@/components/publish/PublishView";
import { AppShell } from "../AppShell";

export const dynamic = "force-dynamic";

/** Đăng bài lên Facebook, YouTube, TikTok, Instagram, LinkedIn (video ngắn lẫn dài, ảnh): chỉ có ở subdomain social (host khác 404, như /insights). */
export default async function PublishPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  // Tab "Cài đặt AI" cũ nay nằm ở trang Cài đặt.
  if ((await searchParams).tab === "ai") redirect("/settings?s=ai");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if ((await headers()).get("x-vertical") !== "social") notFound();
  return (
    <AppShell title="Thư viện">
      <PublishView />
    </AppShell>
  );
}
