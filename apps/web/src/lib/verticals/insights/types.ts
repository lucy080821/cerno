/**
 * Phân tích theo subdomain (hiện có social): từ số liệu đã tải rút ra nhận định có số liệu kèm theo và việc nên thử.
 * Mỗi nhận định chỉ mang SỐ LIỆU (`params`); câu chữ soạn ở components/vertical/insight-text.ts bằng mẫu cố định để dịch được.
 * Hàm tính đều thuần (không gọi mạng, không dùng AI) nên số liệu kiểm chứng được và test được.
 */
export type InsightTheme = "trend" | "content" | "timing" | "engagement" | "platform";
export type Tone = "good" | "warn" | "info";

export type InsightKind =
  // YouTube: danh sách video
  | "yt_trend" | "yt_hit" | "yt_concentration" | "yt_duration" | "yt_weekday" | "yt_cadence" | "yt_gap"
  | "yt_engaged" | "yt_low_engagement" | "yt_subs" | "yt_title" | "yt_topic" | "yt_weak"
  // Số liệu theo ngày và nền tảng
  | "so_trend" | "so_growth" | "so_compare" | "so_reach_per_post" | "so_weekday" | "so_posting" | "so_spike";

export interface Insight {
  /** Ổn định giữa các lần tính: `<loại>:<đối tượng>`. */
  id: string;
  kind: InsightKind;
  theme: InsightTheme;
  tone: Tone;
  /** Mức quan trọng 0–100, dùng để chọn "điểm chính" và sắp xếp. */
  score: number;
  /** Đối tượng lấy từ dữ liệu người dùng (tên video, nền tảng, từ khoá): giao diện không dịch. */
  subject?: string;
  params: Record<string, number | string>;
}

export type TileKey = "yt_videos" | "yt_videos90" | "yt_median_views" | "yt_er" | "yt_total_views" | "so_reach" | "so_engagement" | "so_er" | "so_followers" | "so_posts";

export interface Tile {
  key: TileKey;
  value: number | null;
  /** Kỳ liền trước (để hiện chiều tăng/giảm). */
  prev?: number | null;
  /** Số ngày của kỳ (tile theo khoảng thời gian). */
  days?: number;
  /** Tỷ lệ 0–1 (hiện dạng %). */
  ratio?: boolean;
}

export interface VideoItem {
  title: string;
  date: string;
  views: number;
  /** Lượt xem so với mức bình thường của kênh (1 = bằng trung vị). */
  index: number;
  er: number | null;
}

export interface PlatformRow {
  platform: string;
  reach: number;
  prevReach: number;
  views: number;
  engagement: number;
  prevEngagement: number;
  followers: number;
  prevFollowers: number;
  posts: number;
  prevPosts: number;
}

export type Block =
  | { type: "bars"; key: "recent_videos"; points: { label: string; value: number; young: boolean }[]; baseline: number }
  | { type: "hbars"; key: "duration" | "weekday_videos" | "weekday_reach"; rows: { key: string; value: number; n: number; best: boolean }[]; baseline?: number }
  | { type: "line"; key: "weekly_reach"; points: { label: string; value: number }[] }
  | { type: "videos"; key: "top" | "weak"; items: VideoItem[] }
  | { type: "platforms"; rows: PlatformRow[]; days: number };

/** Lưu ý về chất lượng dữ liệu (không đủ dữ liệu để phân tích phần nào đó). */
export interface ReportNote {
  kind: "few_videos" | "short_data" | "no_posts";
  params: Record<string, number>;
}

export interface InsightReport {
  profile: "youtube" | "social";
  /** Ngày mới nhất trong dữ liệu (yyyy-mm-dd). */
  asOf: string;
  tiles: Tile[];
  insights: Insight[];
  blocks: Block[];
  notes: ReportNote[];
}
