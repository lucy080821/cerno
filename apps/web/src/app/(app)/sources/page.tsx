import { AppShell } from "../AppShell";
import { requirePageUser, workspaceIds } from "../page-user";
import { headers } from "next/headers";
import { envReach, REACH_PROBE, youtubeKeyStatus } from "@/lib/youtube/config";
import { cleanHost, configuredRootDomain, isVerticalId } from "@/lib/verticals/registry";
import { sourceVertical } from "@/lib/verticals/source-vertical";
import { SourcesView } from "./SourcesView";
import { googleYoutube } from "@/lib/oauth/google";
import type { OrderSheetRow, SourceRow } from "./types";

export const dynamic = "force-dynamic";

/** Trang Nguồn dữ liệu: đọc nguồn và Sheet đơn hàng của workspace (qua RLS) rồi hiển thị bằng SourcesView. */
export default async function SourcesPage() {
  const { supabase, user, name } = await requirePageUser();
  const wsIds = await workspaceIds(supabase, user.id);
  const { data } = wsIds.length
    ? await supabase
        .from("data_sources")
        .select("id, name, sheet_name, spreadsheet_id, columns, row_count, last_synced_at, last_error")
        .in("workspace_id", wsIds)
        .order("created_at", { ascending: false })
    : { data: [] };
  // Sheet đơn hàng (migration 0022): chưa chạy migration hoặc lỗi thì coi như chưa nối Sheet nào, trang vẫn dùng được.
  const { data: sheetData } = wsIds.length
    ? await supabase
        .from("order_sheets")
        .select("id, name, channel, sheet_name, last_synced_at, last_error, line_count, order_count, warnings")
        .in("workspace_id", wsIds)
        .order("created_at", { ascending: false })
    : { data: [] };
  const sources = ((data ?? []) as SourceRow[]).map((x) => ({ ...x, vertical: sourceVertical(x.spreadsheet_id, x.columns as never) }));
  const host = (await headers()).get("x-vertical");
  return (
    <AppShell userName={name} title="Nguồn dữ liệu">
      <SourcesView
        current={isVerticalId(host) ? host : null}
        sources={sources}
        orderSheets={(sheetData ?? []) as OrderSheetRow[]}
        apiKey={process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? ""}
        appId={process.env.NEXT_PUBLIC_GOOGLE_APP_ID ?? ""}
        youtubeStatus={youtubeKeyStatus(process.env)}
        analyticsReady={googleYoutube.configured(process.env) && !!process.env.TOKEN_ENCRYPTION_KEY}
        envHint={await envHintOf()}
      />
    </AppShell>
  );
}

/** Tên máy chủ đang phục vụ trang, số biến cấu hình thấy được và đây có phải tên miền chính không (subdomain dùng khóa của tên miền chính). */
async function envHintOf() {
  const host = (await headers()).get("host") ?? "";
  const root = configuredRootDomain();
  return { host, onRootHost: !root || cleanHost(host) === root, ...envReach(process.env, REACH_PROBE) };
}
