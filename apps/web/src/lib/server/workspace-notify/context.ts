import "server-only";
import { NOTIFY_CALC, NOTIFY_COLUMNS } from "@/lib/profit/notify-metrics";
import { isOrdersSource, sourcesForVertical } from "@/lib/notify/vertical-scope";
import { shopName } from "@/lib/shell/sidebar";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/seo";
import type { VerticalId } from "@/lib/verticals/registry";
import type { AlertCtx } from "@/lib/server/alerts/evaluate";
import { liveExec } from "@/lib/server/reports/live";
import type { SourceInfo } from "@/lib/server/alerts/validate";
import { ORDERS_SHEET_NAME, ORDERS_SPREADSHEET_ID } from "@/lib/orders/canonical";
import { ordersExecutor } from "./exec";

/**
 * Cấu trúc cảnh báo theo cửa hàng (không gắn dashboard). Gồm MỌI nguồn của workspace để luật nào cũng chạy được ở cron:
 * nguồn "Đơn hàng đa kênh" (cột chuẩn + cột lãi + trường tổng hợp dựng sẵn) và các nguồn khác (cột thật, truy vấn như dashboard).
 * Trang Cảnh báo của từng subdomain chỉ HIỆN các nguồn hợp với subdomain đó (`sourcesForVertical`).
 */
export interface WorkspaceAlertCtx extends AlertCtx {
  workspaceId: string;
  ordersSourceId: string | null;
  sources: (SourceInfo & { name: string; spreadsheet_id: string | null; sheet_name: string | null })[];
}

/** Nguồn đơn hàng của workspace (service role: chỉ gọi SAU khi đã kiểm quyền). null nếu workspace chưa có dữ liệu đơn hàng. */
export async function findOrdersSourceId(workspaceId: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("data_sources")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("spreadsheet_id", ORDERS_SPREADSHEET_ID)
    .eq("sheet_name", ORDERS_SHEET_NAME)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** null nếu workspace không tồn tại hoặc chưa có nguồn dữ liệu nào. */
export async function loadWorkspaceAlertCtx(workspaceId: string): Promise<WorkspaceAlertCtx | null> {
  const admin = createAdminClient();
  const { data: ws } = await admin.from("workspaces").select("name, owner_id").eq("id", workspaceId).maybeSingle();
  if (!ws) return null;
  const { data: rows } = await admin
    .from("data_sources")
    .select("id, name, sheet_name, spreadsheet_id, columns")
    .eq("workspace_id", workspaceId)
    .order("created_at");
  const sources: WorkspaceAlertCtx["sources"] = [];
  let ordersSourceId: string | null = null;
  for (const r of rows ?? []) {
    const base = { id: r.id as string, spreadsheet_id: (r.spreadsheet_id as string | null) ?? null, sheet_name: (r.sheet_name as string | null) ?? null };
    if (isOrdersSource(base)) {
      ordersSourceId = base.id;
      sources.push({ ...base, name: "Đơn hàng đa kênh", columns: NOTIFY_COLUMNS });
    } else {
      const cols = Array.isArray(r.columns) ? (r.columns as { name: string; type: string }[]) : [];
      sources.push({ ...base, name: (r.name as string | null) || base.sheet_name || "Nguồn dữ liệu", columns: cols.map((c) => ({ name: c.name, type: c.type })) });
    }
  }
  if (!sources.length) return null;
  const ids = new Set(sources.map((s) => s.id));
  const orders = ordersSourceId ? ordersExecutor(workspaceId, ordersSourceId) : null;
  return {
    workspaceId,
    ordersSourceId,
    dashboardName: shopName(ws.name as string | null, ""),
    openUrl: `${siteUrl()}/overview`,
    ownerId: ws.owner_id as string,
    sources,
    calc: ordersSourceId ? NOTIFY_CALC.map((c) => ({ name: c.name, sourceId: ordersSourceId! })) : [],
    calcDefs: (sourceId) => (sourceId === ordersSourceId ? NOTIFY_CALC : []),
    // Chỉ đọc nguồn thuộc CHÍNH workspace này.
    exec: async (sourceId, spec) => {
      if (!ids.has(sourceId)) throw new Error("Nguồn dữ liệu không thuộc cửa hàng này.");
      return sourceId === ordersSourceId && orders ? orders(sourceId, spec) : liveExec(sourceId, spec);
    },
  };
}

/** Phần cấu trúc hiện ở trang Cảnh báo của một subdomain. */
export function scopedSchema(ac: WorkspaceAlertCtx | null, vertical: VerticalId | null) {
  if (!ac) return { sources: [], calc: [] };
  const sources = sourcesForVertical(ac.sources, vertical);
  const ids = new Set(sources.map((s) => s.id));
  return {
    sources: sources.map((s) => ({ id: s.id, name: s.name, columns: s.columns })),
    calc: ac.calc.filter((c) => ids.has(c.sourceId)),
  };
}
