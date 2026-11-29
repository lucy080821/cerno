import { headers } from "next/headers";
import { templatesForHost, getTemplateEntry } from "@/content/templates";
import { isVerticalId } from "@/lib/verticals/registry";
import type { SourceRow } from "../sources/types";
import { AppShell } from "../AppShell";
import { requirePageUser, workspaceIds } from "../page-user";
import { TemplatesView } from "./TemplatesView";
import styles from "../dashboards/dashboards.module.css";

export const dynamic = "force-dynamic";

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ use?: string }> }) {
  const { use } = await searchParams;
  const h = (await headers()).get("x-vertical");
  const entries = templatesForHost(isVerticalId(h) ? h : null);
  // ?use=<id mẫu>: mở sẵn hộp thoại ghép cột của mẫu đó (từ nút "Dùng mẫu này" ở trang chủ vertical).
  const initial = use && entries.some((e) => e.template.id === use) ? getTemplateEntry(use) : undefined;
  const { supabase, user, name } = await requirePageUser();
  const wsIds = await workspaceIds(supabase, user.id);
  const { data } = wsIds.length
    ? await supabase
        .from("data_sources")
        .select("id, name, sheet_name, spreadsheet_id, columns, row_count, last_synced_at, last_error")
        .in("workspace_id", wsIds)
        .order("created_at", { ascending: false })
    : { data: [] };
  return (
    <AppShell userName={name} title="Mẫu dashboard" desc="Chọn một mẫu theo ngành, Cerno tự ghép cột với dữ liệu của bạn rồi tạo dashboard để chỉnh tiếp.">
      <main className={styles.page}>
        <TemplatesView entries={entries} initialId={initial?.template.id} sources={(data ?? []) as SourceRow[]} apiKey={process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? ""} appId={process.env.NEXT_PUBLIC_GOOGLE_APP_ID ?? ""} />
      </main>
    </AppShell>
  );
}
