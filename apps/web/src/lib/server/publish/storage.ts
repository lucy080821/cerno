import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Bucket riêng tư chứa video (migration 0036). Đường dẫn luôn bắt đầu bằng workspace id để policy kiểm được quyền. */
export const VIDEO_BUCKET = "social-videos";

export const ALLOWED_VIDEO_MIME: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export const videoPath = (workspaceId: string, videoId: string, ext: string) => `${workspaceId}/${videoId}.${ext}`;
export const thumbPath = (workspaceId: string, videoId: string) => `${workspaceId}/${videoId}.jpg`;

/** Link tải tạm (mặc định 1 giờ). Lỗi trả null. */
export async function signedUrl(admin: SupabaseClient, path: string | null | undefined, seconds = 3600): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUrl(path, seconds);
  return error ? null : data.signedUrl;
}

/** Nhiều link một lượt (thumbnail của thư viện). */
export async function signedUrls(admin: SupabaseClient, paths: string[], seconds = 3600): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const { data } = await admin.storage.from(VIDEO_BUCKET).createSignedUrls(paths, seconds);
  for (const r of data ?? []) if (r.path && r.signedUrl && !r.error) out.set(r.path, r.signedUrl);
  return out;
}

/** Kích thước thật của file đã tải lên (null = chưa có file). */
export async function objectSize(admin: SupabaseClient, path: string): Promise<number | null> {
  const slash = path.lastIndexOf("/");
  const dir = path.slice(0, slash);
  const name = path.slice(slash + 1);
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).list(dir, { search: name, limit: 5 });
  if (error) return null;
  const hit = (data ?? []).find((o) => o.name === name);
  if (!hit) return null;
  const size = Number((hit.metadata as { size?: number } | null)?.size);
  return Number.isFinite(size) ? size : 0;
}

export async function removeObjects(admin: SupabaseClient, paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => !!p);
  if (list.length) await admin.storage.from(VIDEO_BUCKET).remove(list);
}

/** Xoá toàn bộ video của một workspace (dùng khi xoá tài khoản; Storage không tự xoá theo DB). */
export async function removeWorkspaceVideos(admin: SupabaseClient, workspaceId: string): Promise<void> {
  for (let round = 0; round < 20; round++) {
    const { data, error } = await admin.storage.from(VIDEO_BUCKET).list(workspaceId, { limit: 1000 });
    if (error || !data?.length) return;
    await admin.storage.from(VIDEO_BUCKET).remove(data.map((o) => `${workspaceId}/${o.name}`));
    if (data.length < 1000) return;
  }
}
