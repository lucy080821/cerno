import type { EditQuality } from "./video-edit";

/** Tỉ lệ khung xuất ra cho từng nhóm nền tảng. */
export const FRAMES = [
  { id: "16:9", w: 16, h: 9, label: "Ngang 16:9", where: "YouTube, Facebook, LinkedIn" },
  { id: "9:16", w: 9, h: 16, label: "Dọc 9:16", where: "TikTok, Reels, YouTube Shorts" },
  { id: "1:1", w: 1, h: 1, label: "Vuông 1:1", where: "LinkedIn, Instagram, Facebook" },
  { id: "4:5", w: 4, h: 5, label: "Dọc 4:5", where: "Instagram, Facebook (bảng tin)" },
] as const;
export type FrameId = (typeof FRAMES)[number]["id"];

/** Kích thước đầu ra (số chẵn): cạnh ngắn 720 ở chế độ Nhanh, 1080 ở chế độ Gốc. */
export function frameSize(f: { w: number; h: number }, q: EditQuality): { w: number; h: number } {
  const short = q === "fast" ? 720 : 1080;
  const k = short / Math.min(f.w, f.h);
  const even = (n: number) => Math.round(n / 2) * 2;
  return { w: even(f.w * k), h: even(f.h * k) };
}

/** Video gốc đã đúng tỉ lệ này (lệch dưới 3%) thì không cần xuất lại. */
export function sameAspect(srcW: number, srcH: number, f: { w: number; h: number }): boolean {
  if (!srcW || !srcH) return false;
  return Math.abs(srcW / srcH / (f.w / f.h) - 1) < 0.03;
}

/** Số ký tự mỗi dòng phụ đề hợp với khung (khung hẹp thì dòng ngắn). */
export const subtitleChars = (f: { w: number; h: number }): number => Math.round(Math.max(16, Math.min(40, 14 + 10 * (f.w / f.h) * 1.6)));
