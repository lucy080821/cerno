/**
 * Khung hình trích từ video để AI "xem" (vision). Phần thuần dùng chung ở trình duyệt (trích) và máy chủ (kiểm tra).
 * Khung hình KHÔNG được lưu: chỉ đi từ trình duyệt → máy chủ Cerno → nhà cung cấp AI do người dùng chọn, để mô tả hình ảnh.
 */
export const FRAME_COUNT = 6;
/** Số khung tối đa máy chủ chịu nhận. */
export const MAX_FRAMES = 8;
/** Cạnh dài nhất của mỗi khung (px): đủ để đọc chữ trên màn hình mà vẫn rẻ token. */
export const FRAME_MAX_SIDE = 640;
/** Dung lượng tối đa mỗi khung JPEG. */
export const MAX_FRAME_BYTES = 400_000;
/** Mô tả hình ảnh AI soạn ra, lưu ở `social_videos.visual_summary`. */
export const MAX_VISUAL_CHARS = 1500;

/** Các mốc thời gian (giây) lấy khung: giữa mỗi đoạn chia đều, tránh khung đen đầu/cuối video. */
export function frameTimes(durationSec: number, count = FRAME_COUNT): number[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [];
  const n = Math.max(1, Math.min(MAX_FRAMES, Math.floor(count)));
  return Array.from({ length: n }, (_, i) => +(((i + 0.5) / n) * durationSec).toFixed(2));
}

/** Kích thước khung sau khi thu nhỏ (giữ tỉ lệ, cạnh dài ≤ max, chẵn). */
export function frameSize(w: number, h: number, max = FRAME_MAX_SIDE): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(2, Math.round((w * k) / 2) * 2), h: Math.max(2, Math.round((h * k) / 2) * 2) };
}

/** Đúng là tệp JPEG (3 byte đầu FF D8 FF): máy chủ không tin phần mở rộng/loại MIME do trình duyệt gửi. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}
