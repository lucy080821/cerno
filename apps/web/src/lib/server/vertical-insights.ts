import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ColumnInfo } from "@dashboard/schema";
import { computeSourceInsights, insightProfile, insightsSupported, type InsightReport } from "@/lib/verticals/insights";
import { prepare, type Prepared } from "@/lib/verticals/insights/video-deep";
import { parseVideos } from "@/lib/verticals/insights/video";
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

/**
 * Báo cáo phân tích của MỘT nguồn (null nếu nguồn không khớp hồ sơ nào hoặc không có dữ liệu). Dùng chung cho trang Phân tích kênh và
 * công cụ `channel_insights` của Hỏi AI để hai nơi luôn ra CÙNG số liệu. Nhớ theo phiên bản dữ liệu và ngày.
 */
export async function insightsForSource(sourceId: string, workspaceId: string, columns: ColumnInfo[], vertical: VerticalId, now: Date = new Date()): Promise<InsightReport | null> {
  const match = insightProfile(vertical, columns);
  if (!match) return null;
  const meta = await getSourceMeta(sourceId);
  if (!meta || meta.workspaceId !== workspaceId) return null;
  const today = todayVn(now);
  const key = `${sourceId}|${meta.version}|${today}`;
  let report = memo.get(key);
  if (report === undefined) {
    report = computeSourceInsights(match.id, await getSourceRows(sourceId, meta), match.map, today);
    for (const k of memo.keys()) if (k.startsWith(`${sourceId}|`)) memo.delete(k);
    memo.set(key, report);
    if (memo.size > 60) memo.delete(memo.keys().next().value as string);
  }
  return report;
}

const videoMemo = new Map<string, Prepared>();

/**
 * Danh sách video đã chuẩn bị (tuổi, mức bình thường...) của MỘT nguồn YouTube cho công cụ `video_performance` của Hỏi AI;
 * null nếu nguồn không phải danh sách video. Nhớ theo phiên bản dữ liệu và ngày như `insightsForSource`.
 */
export async function videosForSource(sourceId: string, workspaceId: string, columns: ColumnInfo[], vertical: VerticalId, now: Date = new Date()): Promise<Prepared | null> {
  const match = insightProfile(vertical, columns);
  if (!match || match.id !== "youtube") return null;
  const meta = await getSourceMeta(sourceId);
  if (!meta || meta.workspaceId !== workspaceId) return null;
  const today = todayVn(now);
  const key = `${sourceId}|${meta.version}|${today}`;
  let prepared = videoMemo.get(key);
  if (!prepared) {
    const rows = await getSourceRows(sourceId, meta);
    prepared = prepare(parseVideos({ vertical, rows, col: match.map, labels: {}, dataMax: today, today }));
    for (const k of videoMemo.keys()) if (k.startsWith(`${sourceId}|`)) videoMemo.delete(k);
    videoMemo.set(key, prepared);
    if (videoMemo.size > 20) videoMemo.delete(videoMemo.keys().next().value as string);
  }
  return prepared;
}

export async function loadVerticalInsights(db: SupabaseClient, workspaceId: string, vertical: VerticalId, now: Date = new Date()): Promise<VerticalInsightsResult> {
  if (!insightsSupported(vertical)) return { reports: [] };
  const { data } = await db.from("data_sources").select("id, name, sheet_name, spreadsheet_id, columns").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(40);
  const reports: SourceInsights[] = [];
  for (const r of data ?? []) {
    if (reports.length >= MAX_SOURCES) break;
    if ((r.spreadsheet_id as string | null) === "upload:orders" || !Array.isArray(r.columns)) continue;
    const id = r.id as string;
    try {
      const report = await insightsForSource(id, workspaceId, r.columns as ColumnInfo[], vertical, now);
      if (report) reports.push({ sourceId: id, sourceName: ((r.name as string | null) ?? (r.sheet_name as string | null) ?? "Nguồn dữ liệu").trim(), report });
    } catch (e) {
      console.error("[vertical-insights] source failed", e instanceof Error ? e.message : e);
    }
  }
  return { reports };
}
