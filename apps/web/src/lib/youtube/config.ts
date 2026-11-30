/**
 * Trạng thái cấu hình khóa YouTube API trên máy chủ, để trang Nguồn dữ liệu nói rõ vì sao nút kết nối kênh bị mờ.
 * Chỉ trả TÊN biến môi trường (không bao giờ giá trị khóa). Hàm thuần, nhận `env` để test.
 */
export const YOUTUBE_ENV = "YOUTUBE_API_KEY";

export interface YoutubeKeyStatus {
  ready: boolean;
  /** `missing` = không có biến nào; `empty` = có đúng tên nhưng trống; `typo` = có biến tên gần giống (gõ nhầm, dư dấu cách, chữ thường). */
  problem: null | "missing" | "empty" | "typo";
  /** Tên các biến gần giống (tối đa 5), đã lọc ký tự lạ. */
  similar: string[];
}

export function youtubeKeyStatus(env: Record<string, string | undefined>): YoutubeKeyStatus {
  const v = env[YOUTUBE_ENV];
  if (typeof v === "string" && v.trim() !== "") return { ready: true, problem: null, similar: [] };
  if (typeof v === "string") return { ready: false, problem: "empty", similar: [] };
  const similar = Object.keys(env)
    .filter((k) => /youtube/i.test(k))
    .map((k) => k.replace(/[^\w.\- ]/g, "?").slice(0, 60))
    .slice(0, 5);
  return { ready: false, problem: similar.length ? "typo" : "missing", similar };
}
