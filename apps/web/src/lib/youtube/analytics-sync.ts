import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { importTable, UploadError } from "@/lib/uploads/file-source";
import type { UploadTable } from "@/lib/uploads/table";
import { getAccessToken } from "@/lib/oauth/store";
import { OAuthError } from "@/lib/oauth/types";
import { inWorkspaceQueue } from "@/lib/server/workspace-queue";
import {
  AnalyticsError, DAILY_AN_COLUMNS, DAILY_DAYS, DAILY_METRICS, MAX_VIDEO_ROWS, VIDEO_AN_COLUMNS, VIDEO_DAYS, VIDEO_METRICS,
  buildDailyAnalytics, buildVideoAnalytics, fetchVideoMeta, isoDaysBefore, queryReport, ytAnDailyId, ytAnVideosId,
} from "./analytics";

/** Số ngày lấy báo cáo nguồn truy cập theo ngày (nhiều dòng hơn: mỗi ngày một dòng cho mỗi loại nguồn). */
const TRAFFIC_DAYS = 365;

const table = (columns: UploadTable["columns"], rows: UploadTable["rows"]): UploadTable => ({ columns, rows, headerRow: 0, truncated: false, skippedBlank: 0 });

export interface AnalyticsSyncResult {
  days: number;
  videos: number;
}

/**
 * Đồng bộ số liệu YouTube Analytics của MỘT kết nối vào hai nguồn (theo ngày, theo video); tạo nguồn ở lần đầu, về sau thay toàn bộ dòng.
 * NGƯỜI GỌI giữ `inWorkspaceQueue`. Số liệu của Analytics trễ khoảng 1–2 ngày nên khoảng lấy kết thúc ở hôm qua.
 */
export async function syncYoutubeAnalytics(admin: SupabaseClient, connectionId: string, now = new Date()): Promise<AnalyticsSyncResult> {
  const { data: conn } = await admin
    .from("oauth_connections")
    .select("id, workspace_id, created_by, account_id, account_name, provider")
    .eq("id", connectionId)
    .maybeSingle();
  if (!conn || conn.provider !== "google_youtube") throw new UploadError("Không tìm thấy kết nối YouTube.", 404);
  const workspaceId = conn.workspace_id as string;
  const channelId = conn.account_id as string;
  const label = String(conn.account_name ?? "Kênh YouTube");
  const userId = (conn.created_by as string | null) ?? "";

  try {
    const token = await getAccessToken(admin, connectionId);
    const end = isoDaysBefore(now, 1);
    const [channel, traffic, videos] = await Promise.all([
      queryReport(token, { startDate: isoDaysBefore(now, DAILY_DAYS), endDate: end, metrics: DAILY_METRICS, dimensions: ["day"], sort: "day" }),
      queryReport(token, { startDate: isoDaysBefore(now, TRAFFIC_DAYS), endDate: end, metrics: ["views"], dimensions: ["day", "insightTrafficSourceType"], sort: "day" }),
      queryReport(token, { startDate: isoDaysBefore(now, VIDEO_DAYS), endDate: end, metrics: VIDEO_METRICS, dimensions: ["video"], sort: "-views", maxResults: MAX_VIDEO_ROWS }),
    ]);
    const meta = await fetchVideoMeta(token, videos.rows.map((r) => String(r[videos.headers.indexOf("video")] ?? "")).filter(Boolean));
    const daily = buildDailyAnalytics(channel, traffic);
    const perVideo = buildVideoAnalytics(videos, meta);

    for (const [spreadsheetId, name, sheetName, t] of [
      [ytAnDailyId(channelId), `${label} · YouTube Analytics (theo ngày)`, "Theo ngày", table(DAILY_AN_COLUMNS, daily)],
      [ytAnVideosId(channelId), `${label} · YouTube Analytics (theo video, ${VIDEO_DAYS} ngày)`, "Theo video", table(VIDEO_AN_COLUMNS, perVideo)],
    ] as const) {
      const { data: existing } = await admin.from("data_sources").select("id").eq("workspace_id", workspaceId).eq("spreadsheet_id", spreadsheetId).maybeSingle();
      if (!existing && !userId) throw new UploadError("Người tạo kết nối đã bị xóa; hãy kết nối lại.", 409);
      await importTable({
        user: admin,
        admin,
        userId,
        workspaceId,
        table: t,
        name: name.slice(0, 120),
        sheetName,
        ...(existing ? { replaceId: existing.id as string } : { spreadsheetId }),
      });
    }
    await admin.from("oauth_connections").update({ last_synced_at: new Date().toISOString(), last_error: null }).eq("id", connectionId);
    return { days: daily.length, videos: perVideo.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Không đồng bộ được YouTube Analytics.";
    // Quyền bị thu hồi đã được `getAccessToken` đánh dấu; các lỗi khác chỉ ghi lại để hiện cho người dùng và thử lại sau.
    if (!(e instanceof OAuthError && e.code === "revoked")) await admin.from("oauth_connections").update({ last_error: msg.slice(0, 300) }).eq("id", connectionId);
    throw e;
  }
}

/**
 * Chu kỳ đồng bộ YouTube Analytics. Số liệu của Analytics trễ 1–2 ngày và được YouTube bổ sung dần, nên lấy một lần lúc nửa đêm
 * sẽ thiếu ngày hôm qua cho tới tận hôm sau; lấy mỗi vài giờ thì dữ liệu (và cảnh báo dựa trên nó) luôn gần nhất có thể.
 * Mỗi lần tốn 3 truy vấn Analytics (cron chạy mỗi 30 phút nên thực tế 1–2 giờ/lần), rất nhỏ so với hạn mức.
 */
export const ANALYTICS_SYNC_HOURS = 1.5;

/** Cron: đồng bộ các kết nối YouTube Analytics chưa chạy trong `ANALYTICS_SYNC_HOURS` giờ. Lỗi một kết nối không ảnh hưởng kết nối khác. */
export async function syncDueYoutubeAnalytics(admin: SupabaseClient, limit = 5): Promise<{ checked: number; synced: number; failed: number }> {
  const cutoff = new Date(Date.now() - ANALYTICS_SYNC_HOURS * 3600_000).toISOString();
  const { data } = await admin
    .from("oauth_connections")
    .select("id, workspace_id")
    .eq("provider", "google_youtube")
    .eq("status", "active")
    .or(`last_synced_at.is.null,last_synced_at.lt.${cutoff}`)
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  let synced = 0;
  let failed = 0;
  for (const c of data ?? []) {
    try {
      await inWorkspaceQueue(c.workspace_id as string, () => syncYoutubeAnalytics(admin, c.id as string));
      synced++;
    } catch (e) {
      failed++;
      // Hết hạn mức: các kết nối còn lại cũng sẽ lỗi.
      if (e instanceof AnalyticsError && e.status === 429) break;
    }
  }
  return { checked: data?.length ?? 0, synced, failed };
}
