import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { removeObjects, thumbPath } from "./storage";

/** Lượt tải lên bỏ dở (đóng tab, mất mạng) quá thời gian này thì dọn. */
export const STALE_UPLOAD_MS = 24 * 3600_000;

/**
 * Xoá các mục `uploading` quá hạn cùng file đã tải một phần (mọi phần + ảnh thu nhỏ). Nếu không dọn, dòng này chiếm chỗ trong giới hạn
 * 500 mục còn file chiếm Storage mà không được tính vào hạn mức. Trả số mục đã dọn; lỗi thì trả 0 (cron lần sau thử lại).
 */
export async function purgeStaleUploads(admin: SupabaseClient, now: Date, maxAgeMs = STALE_UPLOAD_MS): Promise<number> {
  const before = new Date(now.getTime() - maxAgeMs).toISOString();
  const { data, error } = await admin.from("social_videos").select("id, workspace_id, storage_path").eq("status", "uploading").lt("created_at", before).limit(200);
  if (error || !data?.length) return 0;
  const rows = data as { id: string; workspace_id: string; storage_path: string | null }[];
  await removeObjects(admin, rows.flatMap((r) => [r.storage_path, thumbPath(r.workspace_id, r.id)]));
  const { error: delErr } = await admin.from("social_videos").delete().in("id", rows.map((r) => r.id));
  return delErr ? 0 : rows.length;
}
