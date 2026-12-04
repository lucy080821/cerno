import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { UploadTable } from "@/lib/uploads/table";
import { importTable, UploadError } from "@/lib/uploads/file-source";
import { youtubeKeyStatus } from "./config";
import { startOfDayVn } from "@/lib/plan";
import { channelIdFromSpreadsheetId, fetchChannel, isYoutubeSourceId, parseChannelInput, ytDailySpreadsheetId, ytSpreadsheetId, YT_COLUMNS, YouTubeError, type ChannelData } from "./api";
import { buildDailyRows, DAILY_COLUMNS, MAX_SNAPSHOTS, vnDay, type Snapshot } from "./daily";

export const youtubeConfigured = (): boolean => youtubeKeyStatus(process.env).ready;

function key(): string {
  // Cắt dấu cách/xuống dòng thừa khi dán khóa vào bảng cấu hình.
  const k = process.env.YOUTUBE_API_KEY?.trim();
  if (!k) throw new YouTubeError("Chưa cấu hình khóa YouTube API trên máy chủ. Liên hệ quản trị.", 503);
  return k;
}

const toTable = (d: ChannelData): UploadTable => ({ columns: YT_COLUMNS, rows: d.rows, headerRow: 0, truncated: d.truncated, skippedBlank: 0 });

/**
 * Chụp số liệu công khai của kênh hôm nay (giờ VN) rồi dựng lại nguồn "theo ngày" từ các ảnh chụp.
 * Làm hết sức: chưa chạy migration 0029, hết hạn mức nguồn hay lỗi bất kỳ đều KHÔNG được làm hỏng việc cập nhật danh sách video.
 * Nguồn "theo ngày" chỉ được tạo khi đã có từ 2 ảnh chụp (một ảnh thì chưa có gì để so sánh, khỏi tốn một chỗ trong hạn mức nguồn).
 */
async function recordDaily(args: { user: SupabaseClient; admin: SupabaseClient; userId: string | null; workspaceId: string; data: ChannelData }): Promise<void> {
  const { admin, workspaceId, data } = args;
  const { stats } = data;
  if (stats.totalViews === null || stats.videoCount === null) return;
  try {
    const up = await admin
      .from("youtube_snapshots")
      .upsert({ workspace_id: workspaceId, channel_id: data.channelId, day: vnDay(new Date()), subscribers: stats.subscribers, total_views: stats.totalViews, video_count: stats.videoCount }, { onConflict: "workspace_id,channel_id,day" });
    if (up.error) return;
    const { data: rows } = await admin
      .from("youtube_snapshots")
      .select("day, subscribers, total_views, video_count")
      .eq("workspace_id", workspaceId)
      .eq("channel_id", data.channelId)
      .order("day", { ascending: false })
      .limit(MAX_SNAPSHOTS);
    const snaps: Snapshot[] = (rows ?? []).map((r) => ({ day: String(r.day), subscribers: r.subscribers === null ? null : Number(r.subscribers), totalViews: Number(r.total_views), videoCount: Number(r.video_count) }));
    if (snaps.length < 2) return;
    const table: UploadTable = { columns: DAILY_COLUMNS, rows: buildDailyRows(snaps), headerRow: 0, truncated: false, skippedBlank: 0 };
    const spreadsheetId = ytDailySpreadsheetId(data.channelId);
    const { data: existing } = await admin.from("data_sources").select("id").eq("workspace_id", workspaceId).eq("spreadsheet_id", spreadsheetId).maybeSingle();
    let userId = args.userId;
    if (!existing && !userId) {
      // Chạy nền (không có người dùng): lấy người tạo nguồn video làm người tạo nguồn theo ngày.
      const { data: src } = await admin.from("data_sources").select("created_by").eq("workspace_id", workspaceId).eq("spreadsheet_id", ytSpreadsheetId(data.channelId)).maybeSingle();
      userId = (src?.created_by as string | null) ?? null;
      if (!userId) return;
    }
    await importTable({
      user: args.user,
      admin,
      userId: userId ?? "",
      workspaceId,
      table,
      name: `${data.title} · YouTube theo ngày`.slice(0, 120),
      sheetName: "Theo ngày",
      ...(existing ? { replaceId: existing.id as string } : { spreadsheetId }),
    });
  } catch (e) {
    console.error("[youtube/daily]", e instanceof Error ? e.message : e);
  }
}

export interface ConnectedChannel {
  sourceId: string;
  channelTitle: string;
  videos: number;
  truncated: boolean;
}

/** Kết nối một kênh YouTube (theo link/@tên): lấy số liệu công khai và lưu thành nguồn dữ liệu. NGƯỜI GỌI giữ `inWorkspaceQueue` và đã kiểm quyền sửa. */
export async function connectYoutube(args: { user: SupabaseClient; admin: SupabaseClient; userId: string; workspaceId: string; input: string }): Promise<ConnectedChannel> {
  const data = await fetchChannel(key(), parseChannelInput(args.input));
  if (!data.rows.length) throw new YouTubeError("Kênh này chưa có video công khai nào.", 404);
  const r = await importTable({
    user: args.user,
    admin: args.admin,
    userId: args.userId,
    workspaceId: args.workspaceId,
    table: toTable(data),
    name: `YouTube: ${data.title}`.slice(0, 120),
    sheetName: "Video",
    spreadsheetId: ytSpreadsheetId(data.channelId),
  });
  await recordDaily({ user: args.user, admin: args.admin, userId: args.userId, workspaceId: args.workspaceId, data });
  return { sourceId: r.sourceId, channelTitle: data.title, videos: r.rowCount, truncated: data.truncated };
}

/** Lấy lại số liệu của một nguồn YouTube đã kết nối và thay toàn bộ dòng. `db` có thể là service role (chạy nền) hoặc client người dùng. */
export async function refreshYoutube(args: { db: SupabaseClient; admin: SupabaseClient; userId: string | null; workspaceId: string; sourceId: string; spreadsheetId: string }): Promise<{ videos: number }> {
  if (!isYoutubeSourceId(args.spreadsheetId)) throw new UploadError("Đây không phải nguồn YouTube.", 400);
  const data = await fetchChannel(key(), { by: "id", value: channelIdFromSpreadsheetId(args.spreadsheetId) });
  const r = await importTable({
    user: args.db,
    admin: args.admin,
    userId: args.userId ?? "",
    workspaceId: args.workspaceId,
    table: toTable(data),
    name: `YouTube: ${data.title}`.slice(0, 120),
    sheetName: "Video",
    replaceId: args.sourceId,
  });
  await recordDaily({ user: args.db, admin: args.admin, userId: args.userId, workspaceId: args.workspaceId, data });
  return { videos: r.rowCount };
}

/** Cron: làm mới các kênh YouTube đã quá chu kỳ. Lỗi một kênh không ảnh hưởng kênh khác và được ghi vào `last_error` của nguồn. */
export async function syncDueYoutube(admin: SupabaseClient, limit = 10): Promise<{ checked: number; refreshed: number; failed: number }> {
  if (!youtubeConfigured()) return { checked: 0, refreshed: 0, failed: 0 };
  // Mỗi kênh được lấy MỘT lần mỗi ngày dương lịch (giờ VN), ngay từ lần cron đầu tiên sau nửa đêm: ảnh chụp hằng ngày
  // cần rơi đúng từng ngày (chu kỳ "24 giờ" trôi dần nên sẽ có ngày bị bỏ sót). Mỗi lần lấy tốn hạn mức khóa API dùng chung.
  const cutoff = startOfDayVn(new Date());
  const { data } = await admin
    .from("data_sources")
    .select("id, workspace_id, spreadsheet_id, last_synced_at")
    .like("spreadsheet_id", "upload:youtube-%")
    .or(`last_synced_at.is.null,last_synced_at.lt.${cutoff}`)
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  let refreshed = 0;
  let failed = 0;
  for (const s of data ?? []) {
    try {
      await refreshYoutube({ db: admin, admin, userId: null, workspaceId: s.workspace_id as string, sourceId: s.id as string, spreadsheetId: s.spreadsheet_id as string });
      refreshed++;
    } catch (e) {
      failed++;
      const msg = e instanceof Error ? e.message : "Không cập nhật được kênh YouTube.";
      await admin.from("data_sources").update({ last_error: msg.slice(0, 300), last_synced_at: new Date().toISOString() }).eq("id", s.id as string);
      // Hết hạn mức thì các kênh còn lại cũng sẽ lỗi: dừng sớm.
      if (e instanceof YouTubeError && e.status === 429) break;
    }
  }
  return { checked: data?.length ?? 0, refreshed, failed };
}
