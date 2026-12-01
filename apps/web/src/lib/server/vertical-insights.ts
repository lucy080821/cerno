import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ColumnInfo } from "@dashboard/schema";
import { computeSourceInsights, insightProfile, insightsSupported, type InsightReport } from "@/lib/verticals/insights";
import type { VerticalId } from "@/lib/verticals/registry";
import { todayVn } from "./alerts/windows";
import { getSourceMeta, getSourceRows } from "./row-cache";

/**
 * Phân tích của một subdomain (hiện social): đọc các nguồn dữ liệu của workspace (qua RLS), nguồn nào có cột khớp hồ sơ phân tích
 * thì tính báo cáo từ dữ liệu của nó (lib/verticals/insights). Cùng cách chọn nguồn với việc cần làm (vertical-todos.ts).
 */
export interface SourceInsights {
  sourceId: string;
  sourceName: string;
  report: InsightReport;
}

export interface VerticalInsightsResult {
  reports: SourceInsights[];
}

const MAX_SOURCES = 4;
const memo = new Map<string, InsightReport | null>();

export async function loadVerticalInsights(db: SupabaseClient, workspaceId: string, vertical: VerticalId, now: Date = new Date()): Promise<VerticalInsightsResult> {
  if (!insightsSupported(vertical)) return { reports: [] };
  const { data } = await db.from("data_sources").select("id, name, sheet_name, spreadsheet_id, columns").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(40);
  const today = todayVn(now);
  const reports: SourceInsights[] = [];
  for (const r of data ?? []) {
    if (reports.length >= MAX_SOURCES) break;
    if ((r.spreadsheet_id as string | null) === "upload:orders" || !Array.isArray(r.columns)) continue;
    const match = insightProfile(vertical, r.columns as ColumnInfo[]);
    if (!match) continue;
    const id = r.id as string;
    try {
      const meta = await getSourceMeta(id);
      if (!meta || meta.workspaceId !== workspaceId) continue;
      // Nhớ theo phiên bản dữ liệu và ngày: cùng dữ liệu trong cùng ngày thì không tính lại.
      const key = `${id}|${meta.version}|${today}`;
      let report = memo.get(key);
      if (report === undefined) {
        report = computeSourceInsights(match.id, await getSourceRows(id, meta), match.map, today);
        for (const k of memo.keys()) if (k.startsWith(`${id}|`)) memo.delete(k);
        memo.set(key, report);
        if (memo.size > 60) memo.delete(memo.keys().next().value as string);
      }
      if (report) reports.push({ sourceId: id, sourceName: ((r.name as string | null) ?? (r.sheet_name as string | null) ?? "Nguồn dữ liệu").trim(), report });
    } catch (e) {
      console.error("[vertical-insights] source failed", e instanceof Error ? e.message : e);
    }
  }
  return { reports };
}
