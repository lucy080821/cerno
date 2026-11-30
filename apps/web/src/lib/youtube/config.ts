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

/**
 * Máy chủ có nhận được các biến cấu hình đặt trong bảng hosting hay không: đếm xem bao nhiêu biến trong `names` đang có giá trị.
 * Chỉ trả SỐ ĐẾM (không tên, không giá trị). Nếu hầu hết đều thiếu thì cả bảng biến không tới được tiến trình đang chạy
 * (lỗi ở hosting), còn nếu chỉ riêng biến YouTube thiếu thì lỗi nằm ở chính biến đó.
 */
export function envReach(env: Record<string, string | undefined>, names: readonly string[]): { seen: number; total: number } {
  return { seen: names.filter((n) => typeof env[n] === "string" && env[n]!.trim() !== "").length, total: names.length };
}

/** Các biến chỉ-server mà Cerno thường đặt cùng lúc với khóa YouTube (dùng cho `envReach`). */
export const REACH_PROBE = ["ANTHROPIC_API_KEY", "UNSUBSCRIBE_SECRET", "AI_USER_DAILY_PAID", "AI_USER_MONTHLY_PAID", "AI_MONTHLY_BUDGET_USD"] as const;
