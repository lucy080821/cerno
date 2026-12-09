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
/** Bản video đã in phụ đề (luôn mp4, tạo ở trình duyệt). */
export const subtitledPath = (workspaceId: string, videoId: string) => `${workspaceId}/${videoId}-sub.mp4`;
export const thumbPath = (workspaceId: string, videoId: string) => `${workspaceId}/${videoId}.jpg`;
/**
 * File ảnh của thư viện ảnh: luôn JPEG, tên có thêm 8 ký tự ngẫu nhiên (mỗi lần sửa ảnh là một file mới, nên link cũ không lẫn ảnh mới
 * và không trùng tên với ảnh thu nhỏ `<id>.jpg`). Khớp MEDIA_PATH_RE ở lib/publish/media-token.ts.
 */
export const imagePath = (workspaceId: string, imageId: string, rand: string) => `${workspaceId}/${imageId}-${rand}.jpg`;
/** Ảnh bìa người dùng chọn cho bài đăng (khớp COVER_PATH_RE ở lib/publish/types.ts). */
export const coverPath = (workspaceId: string, videoId: string, rand: string) => `${workspaceId}/covers/${videoId}-${rand}.jpg`;
export const coverBelongs = (path: string, workspaceId: string) => path.startsWith(`${workspaceId}/covers/`);

/** Xoá mọi ảnh bìa của một video (tên bắt đầu bằng id video). */
export async function removeVideoCovers(admin: SupabaseClient, workspaceId: string, videoId: string): Promise<void> {
  const dir = `${workspaceId}/covers`;
  const { data } = await admin.storage.from(VIDEO_BUCKET).list(dir, { search: videoId, limit: 100 });
  const names = (data ?? []).map((o) => o.name).filter((n) => n.startsWith(`${videoId}-`));
  if (names.length) await admin.storage.from(VIDEO_BUCKET).remove(names.map((n) => `${dir}/${n}`));
}

/** Đọc ảnh bìa (tối đa COVER_MAX_BYTES + chút dư). */
export async function readCover(admin: SupabaseClient, path: string, maxBytes: number): Promise<Uint8Array | null> {
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).download(path);
  if (error || !data || data.size > maxBytes) return null;
  return new Uint8Array(await data.arrayBuffer());
}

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
  // Thư mục con `covers/` (ảnh bìa) trước, rồi tới file ở thư mục gốc của workspace.
  for (const dir of [`${workspaceId}/covers`, workspaceId]) {
    for (let round = 0; round < 20; round++) {
      const { data, error } = await admin.storage.from(VIDEO_BUCKET).list(dir, { limit: 1000 });
      // Mục không có `id` là thư mục con (vd covers), không xoá được bằng remove.
      const files = (data ?? []).filter((o) => o.id);
      if (error || !files.length) break;
      await admin.storage.from(VIDEO_BUCKET).remove(files.map((o) => `${dir}/${o.name}`));
      if ((data ?? []).length < 1000) break;
    }
  }
}

/** Đọc vài byte đầu của file để kiểm chữ ký (vd ảnh phải là JPEG thật). Lỗi trả null. */
export async function headBytes(admin: SupabaseClient, path: string, n = 16): Promise<Uint8Array | null> {
  const url = await signedUrl(admin, path, 120);
  if (!url) return null;
  try {
    const res = await fetch(url, { headers: { range: `bytes=0-${n - 1}` }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer()).slice(0, n);
  } catch {
    return null;
  }
}
