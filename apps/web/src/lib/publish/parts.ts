/**
 * Video lớn lưu thành NHIỀU PHẦN trên Supabase Storage: gói Free của Supabase chặn cứng mỗi file 50 MB (không nâng được bằng
 * `file_size_limit` của bucket), nên trình duyệt cắt video thành các phần `STORAGE_PART_BYTES` rồi tải từng phần. Khi xem/đăng,
 * máy chủ ghép lại theo khoảng byte (`partSlices`). Hàm thuần, có test.
 *
 * Quy ước đường dẫn lưu ở `social_videos.storage_path`:
 *  - một file: `<ws>/<id>.mp4` (như cũ, mọi video tải trước đây);
 *  - nhiều phần: `<ws>/<id>.mp4#p<N>`, các object thật là `<ws>/<id>.mp4.part000` … `.part<N-1>`; mọi phần trừ phần cuối dài
 *    đúng `STORAGE_PART_BYTES` (máy chủ kiểm lúc hoàn tất), nên vị trí byte suy ra được mà không cần lưu thêm gì.
 */
export const STORAGE_PART_BYTES = 45 * 1024 * 1024;
/** Tối đa số phần (khớp `#p\d{1,3}`). */
export const MAX_PARTS = 999;

export function partCount(size: number, partBytes = STORAGE_PART_BYTES): number {
  return Math.max(1, Math.ceil(size / partBytes));
}

/** Đường dẫn lưu trong DB cho file `path` gồm `parts` phần. */
export function withParts(path: string, parts: number): string {
  return parts > 1 ? `${path}#p${parts}` : path;
}

/** Tách đường dẫn lưu thành đường dẫn gốc + số phần (1 = file đơn). */
export function splitStored(stored: string): { path: string; parts: number } {
  const m = /^(.*)#p(\d{1,3})$/.exec(stored);
  if (!m) return { path: stored, parts: 1 };
  const parts = Number(m[2]);
  return parts > 1 ? { path: m[1] as string, parts } : { path: m[1] as string, parts: 1 };
}

export const isMultipart = (stored: string | null | undefined) => !!stored && splitStored(stored).parts > 1;

export const partObject = (path: string, i: number) => `${path}.part${String(i).padStart(3, "0")}`;

/** Các object thật trên Storage của một đường dẫn lưu. */
export function partObjects(stored: string): string[] {
  const { path, parts } = splitStored(stored);
  if (parts <= 1) return [path];
  return Array.from({ length: parts }, (_, i) => partObject(path, i));
}

/**
 * Các đoạn cần đọc để có byte [start, endExclusive) của cả video: phần thứ `index`, byte [from, to) trong phần đó.
 * Khoảng nằm ngoài kích thước bị kẹp lại; khoảng rỗng trả [].
 */
export function partSlices(size: number, start: number, endExclusive: number, partBytes = STORAGE_PART_BYTES): { index: number; from: number; to: number }[] {
  const a = Math.max(0, Math.floor(start));
  const b = Math.min(size, Math.floor(endExclusive));
  const out: { index: number; from: number; to: number }[] = [];
  for (let pos = a; pos < b; ) {
    const index = Math.floor(pos / partBytes);
    const partEnd = Math.min(size, (index + 1) * partBytes);
    const end = Math.min(b, partEnd);
    out.push({ index, from: pos - index * partBytes, to: end - index * partBytes });
    pos = end;
  }
  return out;
}

/** Kích thước từng phần phải đúng quy ước (mọi phần trừ phần cuối dài đúng `partBytes`, phần cuối 1..partBytes). */
export function validPartSizes(sizes: (number | null)[], partBytes = STORAGE_PART_BYTES): boolean {
  if (sizes.length === 0) return false;
  return sizes.every((s, i) => s !== null && (i < sizes.length - 1 ? s === partBytes : s > 0 && s <= partBytes));
}

/**
 * Đọc một header `Range: bytes=a-b` (một khoảng). Trả [start, endExclusive) hoặc null nếu không có header;
 * "invalid" nếu khoảng không đáp ứng được (416).
 */
export function parseRange(header: string | null, size: number): [number, number] | null | "invalid" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return "invalid";
  if (m[1] === "") {
    const n = Number(m[2]);
    if (n <= 0) return "invalid";
    return [Math.max(0, size - n), size];
  }
  const s = Number(m[1]);
  const e = m[2] === "" ? size : Math.min(size, Number(m[2]) + 1);
  if (s >= size || e <= s) return "invalid";
  return [s, e];
}
