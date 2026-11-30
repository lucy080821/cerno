import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { UploadTable } from "@/lib/uploads/table";
import { importTable, UploadError } from "@/lib/uploads/file-source";
import { youtubeKeyStatus } from "./config";
import { channelIdFromSpreadsheetId, fetchChannel, isYoutubeSourceId, parseChannelInput, ytSpreadsheetId, YT_COLUMNS, YouTubeError, type ChannelData } from "./api";

export const youtubeConfigured = (): boolean => youtubeKeyStatus(process.env).ready;

function key(): string {
  // Cắt dấu cách/xuống dòng thừa khi dán khóa vào bảng cấu hình.
  const k = process.env.YOUTUBE_API_KEY?.trim();
  if (!k) throw new YouTubeError("Chưa cấu hình khóa YouTube API trên máy chủ. Liên hệ quản trị.", 503);
  return k;
}

const toTable = (d: ChannelData): UploadTable => ({ columns: YT_COLUMNS, rows: d.rows, headerRow: 0, truncated: d.truncated, skippedBlank: 0 });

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
  return { videos: r.rowCount };
}

/** Chu kỳ tự cập nhật nguồn YouTube: 24 giờ (số liệu công khai đổi chậm, và mỗi lần lấy tốn hạn mức khóa API dùng chung). */
export const YT_REFRESH_HOURS = 24;

/** Cron: làm mới các kênh YouTube đã quá chu kỳ. Lỗi một kênh không ảnh hưởng kênh khác và được ghi vào `last_error` của nguồn. */
export async function syncDueYoutube(admin: SupabaseClient, limit = 10): Promise<{ checked: number; refreshed: number; failed: number }> {
  if (!youtubeConfigured()) return { checked: 0, refreshed: 0, failed: 0 };
  const cutoff = new Date(Date.now() - YT_REFRESH_HOURS * 3600_000).toISOString();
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
