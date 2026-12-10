import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createMediaToken, mediaSecret } from "@/lib/publish/media-token";
import { partObjects, partSlices, splitStored, validPartSizes } from "@/lib/publish/parts";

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

/** Xoá object; đường dẫn video nhiều phần (`…#pN`) được mở thành mọi phần của nó. */
export async function removeObjects(admin: SupabaseClient, paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => !!p).flatMap(partObjects);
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

/**
 * Tổng dung lượng của video đã tải lên (một file hoặc nhiều phần). null = thiếu file, hoặc các phần sai quy ước
 * (mọi phần trừ phần cuối phải dài đúng STORAGE_PART_BYTES để đọc theo khoảng byte được).
 */
export async function storedSize(admin: SupabaseClient, stored: string): Promise<number | null> {
  const objs = partObjects(stored);
  if (objs.length === 1) return objectSize(admin, objs[0] as string);
  const { path } = splitStored(stored);
  const slash = path.lastIndexOf("/");
  const dir = path.slice(0, slash);
  const base = path.slice(slash + 1);
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).list(dir, { search: `${base}.part`, limit: 1000 });
  if (error) return null;
  const byName = new Map((data ?? []).map((o) => [o.name, Number((o.metadata as { size?: number } | null)?.size)]));
  const sizes = objs.map((o) => {
    const n = byName.get(o.slice(slash + 1));
    return n !== undefined && Number.isFinite(n) ? n : null;
  });
  if (!validPartSizes(sizes)) return null;
  return (sizes as number[]).reduce((a, b) => a + b, 0);
}

/**
 * Đọc video lưu ở Storage theo khoảng byte, ghép qua các phần. Link có chữ ký của từng phần được nhớ 30 phút.
 */
export function storedReader(admin: SupabaseClient, stored: string, size: number) {
  const objs = partObjects(stored);
  const cache = new Map<number, { url: string; at: number }>();
  const urlOf = async (i: number) => {
    const c = cache.get(i);
    if (c && Date.now() - c.at < 30 * 60_000) return c.url;
    const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUrl(objs[i] as string, 3600);
    if (error || !data) throw new Error("Không tạo được link video");
    cache.set(i, { url: data.signedUrl, at: Date.now() });
    return data.signedUrl;
  };
  const fetchSlice = async (i: number, from: number, to: number, signal?: AbortSignal) => {
    const res = await fetch(await urlOf(i), { headers: { range: `bytes=${from}-${to - 1}` }, signal: signal ?? AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error("Không đọc được video");
    return res;
  };
  const slices = (start: number, end: number) =>
    objs.length === 1 ? (start < end ? [{ index: 0, from: Math.max(0, start), to: Math.min(size, end) }] : []) : partSlices(size, start, end);
  return {
    /** Link có chữ ký của file (chỉ có nghĩa với file đơn). */
    signedUrl: () => urlOf(0),
    /** Byte [start, endExclusive). */
    async read(start: number, end: number): Promise<Uint8Array> {
      const bufs: Uint8Array[] = [];
      for (const s of slices(start, end)) {
        const res = await fetchSlice(s.index, s.from, s.to);
        const buf = new Uint8Array(await res.arrayBuffer());
        // Máy chủ không hỗ trợ Range (trả cả file): tự cắt.
        bufs.push(res.status === 206 ? buf : buf.slice(s.from, s.to));
      }
      if (bufs.length === 1) return bufs[0] as Uint8Array;
      const out = new Uint8Array(bufs.reduce((n, b) => n + b.length, 0));
      let o = 0;
      for (const b of bufs) {
        out.set(b, o);
        o += b.length;
      }
      return out;
    },
    /** Luồng byte [start, endExclusive) (proxy phát video), huỷ được bằng `signal`. */
    stream(start: number, end: number, signal: AbortSignal): ReadableStream<Uint8Array> {
      const list = slices(start, end);
      let k = 0;
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      return new ReadableStream<Uint8Array>({
        async pull(ctrl) {
          for (;;) {
            if (!reader) {
              const s = list[k++];
              if (!s) return ctrl.close();
              const res = await fetchSlice(s.index, s.from, s.to, signal);
              if (res.status !== 206 || !res.body) throw new Error("Không đọc được video");
              reader = res.body.getReader();
            }
            const { done, value } = await reader.read();
            if (done) {
              reader = null;
              continue;
            }
            ctrl.enqueue(value);
            return;
          }
        },
        async cancel() {
          await reader?.cancel().catch(() => undefined);
        },
      });
    },
  };
}

/**
 * Link để trình duyệt phát video: file đơn = link có chữ ký của Storage; nhiều phần = link proxy của Cerno (tương đối, cùng tên miền).
 */
export async function videoViewUrl(admin: SupabaseClient, stored: string | null | undefined, size: number | null | undefined): Promise<string | null> {
  if (!stored) return null;
  if (partObjects(stored).length === 1) return signedUrl(admin, stored);
  if (!size) return null;
  try {
    return `/api/publish/media/${createMediaToken(stored, mediaSecret(), Date.now(), Number(size))}`;
  } catch {
    return null;
  }
}
