import type { Platform } from "./types";

/**
 * Canh giờ đăng chính xác cho bài do CERNO tự đăng (TikTok luôn vậy; YouTube/Facebook khi không hẹn được trên nền tảng).
 * Bộ hẹn giờ (cron) chỉ chạy mỗi 5 phút nên bài có thể lệch tới 5 phút. Máy chủ Node chạy liên tục nên mỗi phút nó xem các bài
 * sắp tới giờ và đặt hẹn (setTimeout) tới đúng thời điểm, BẮT ĐẦU TẢI LÊN SỚM một chút để lúc nền tảng xử lý xong là vừa tới giờ.
 * Hàm thuần: tính thời điểm bắt đầu cho từng bài.
 */

/** Nhìn trước bao xa (lớn hơn chu kỳ quét 1 phút để không sót). */
export const LOOKAHEAD_MS = 3 * 60_000;

/**
 * Thời gian chuẩn bị ước tính trước giờ hẹn: tải file từ kho lên nền tảng + nền tảng xử lý video. Video càng nặng càng bắt đầu sớm.
 * TikTok xử lý lâu hơn hai nền tảng còn lại. Kẹp trong khoảng [min, max] để không đăng quá sớm.
 */
const LEAD: Record<Platform, { base: number; perMb: number; max: number }> = {
  tiktok: { base: 40_000, perMb: 1_000, max: 120_000 },
  facebook: { base: 20_000, perMb: 400, max: 60_000 },
  youtube: { base: 10_000, perMb: 400, max: 45_000 },
  // Instagram tự tải file từ link rồi xử lý Reels (giống Facebook).
  instagram: { base: 30_000, perMb: 500, max: 90_000 },
  linkedin: { base: 20_000, perMb: 400, max: 60_000 },
};

export function leadMs(platform: Platform, sizeBytes: number | null | undefined): number {
  const l = LEAD[platform];
  const mb = Math.max(0, Number(sizeBytes) || 0) / (1024 * 1024);
  return Math.round(Math.min(l.max, l.base + mb * l.perMb));
}

/**
 * Bài đã tải lên và hẹn giờ SẴN trên YouTube/Facebook (`native`): nền tảng tự công khai đúng giờ nên Cerno không đăng gì, chỉ cần
 * kiểm tra ngay SAU giờ hẹn để cập nhật trạng thái (trước đây phải chờ cron 5 phút nên bài trông như đăng trễ tới 5 phút).
 */
export const NATIVE_CHECK_DELAY_MS = 5_000;

export interface UpcomingPost {
  id: string;
  platform: Platform;
  scheduledAt: string;
  sizeBytes: number | null;
  native?: boolean;
}

/** Thời điểm (ms) bắt đầu đăng cho từng bài sắp tới giờ; bài đã đặt hẹn (`armed`, khoá = id|giờ) thì bỏ qua. */
export function planTimers(posts: UpcomingPost[], now: number, armed: ReadonlySet<string>): { id: string; key: string; fireAt: number }[] {
  const out: { id: string; key: string; fireAt: number }[] = [];
  for (const p of posts) {
    const at = Date.parse(p.scheduledAt);
    if (!Number.isFinite(at)) continue;
    const key = `${p.id}|${at}`;
    if (armed.has(key)) continue;
    const fireAt = Math.max(now, p.native ? at + NATIVE_CHECK_DELAY_MS : at - leadMs(p.platform, p.sizeBytes));
    if (fireAt - now > LOOKAHEAD_MS) continue;
    out.push({ id: p.id, key, fireAt });
  }
  return out;
}
