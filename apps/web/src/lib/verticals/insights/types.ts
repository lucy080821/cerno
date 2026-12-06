import type { AdBench } from "./ad-verdict";

/**
 * Phân tích theo subdomain (hiện có social): từ số liệu đã tải rút ra nhận định có số liệu kèm theo và việc nên thử.
 * Mỗi nhận định chỉ mang SỐ LIỆU (`params`); câu chữ soạn ở components/vertical/insight-text.ts bằng mẫu cố định để dịch được.
 * Hàm tính đều thuần (không gọi mạng, không dùng AI) nên số liệu kiểm chứng được và test được.
 */
export type InsightTheme = "trend" | "content" | "timing" | "engagement" | "platform" | "money" | "growth";
export type Tone = "good" | "warn" | "info";

export type InsightKind =
  // YouTube: danh sách video
  | "yt_trend" | "yt_hit" | "yt_concentration" | "yt_duration" | "yt_weekday" | "yt_cadence" | "yt_gap"
  | "yt_engaged" | "yt_low_engagement" | "yt_subs" | "yt_title" | "yt_topic" | "yt_weak"
  // Số liệu theo ngày và nền tảng
  | "so_trend" | "so_growth" | "so_compare" | "so_reach_per_post" | "so_weekday" | "so_posting" | "so_spike"
  // Quảng cáo
  | "ad_waste" | "ad_reallocate" | "ad_platform" | "ad_trend" | "ad_fatigue" | "ad_weekday"
  // Website (GA4)
  | "web_trend" | "web_source_best" | "web_source_weak" | "web_page_leak" | "web_page_best" | "web_weekday"
  // Search Console
  | "seo_trend" | "seo_quickwins" | "seo_ctr_gap" | "seo_decline" | "seo_concentration";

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

export type TileKey = "yt_videos" | "yt_videos90" | "yt_median_views" | "yt_er" | "yt_total_views" | "so_reach" | "so_engagement" | "so_er" | "so_followers" | "so_posts"
  | "ad_spend" | "ad_revenue" | "ad_roas" | "ad_cpa" | "ad_ctr" | "ad_cvr"
  | "web_sessions" | "web_conversions" | "web_cr" | "web_revenue" | "web_bounce"
  | "seo_clicks" | "seo_impressions" | "seo_ctr" | "seo_position";

export interface Tile {
  key: TileKey;
  value: number | null;
  /** Kỳ liền trước (để hiện chiều tăng/giảm). */
  prev?: number | null;
  /** Số ngày của kỳ (tile theo khoảng thời gian). */
  days?: number;
  /** Tỷ lệ 0–1 (hiện dạng %). */
  ratio?: boolean;
  /** Bội số (ROAS 2,4×). */
  multiple?: boolean;
  /** Số có phần lẻ (vị trí trung bình 7,3). */
  decimal?: boolean;
  /** Số nhỏ đi là tốt (chi phí mỗi chuyển đổi, vị trí tìm kiếm, tỷ lệ thoát): đảo màu tăng/giảm. */
  lowerIsBetter?: boolean;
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

export type { ScaleRow } from "./ad-scale";
import type { ScaleRow } from "./ad-scale";

export interface CampaignRow {
  name: string;
  platform: string;
  spend: number;
  prevSpend: number;
  revenue: number | null;
  conversions: number | null;
  roas: number | null;
  cpa: number | null;
  ctr: number | null;
  /** Tỷ lệ chuyển đổi 0–1 (chuyển đổi / lượt nhấp); null nếu thiếu cột chuyển đổi hoặc lượt nhấp. */
  cvr: number | null;
}

/** Số liệu gộp của cả tài khoản hoặc một nền tảng, đủ để đánh giá hiệu quả. */
export interface AdTotals {
  name: string;
  spend: number;
  revenue: number | null;
  conversions: number | null;
  ctr: number | null;
  cvr: number | null;
}

export interface SourceRow {
  name: string;
  sessions: number;
  prevSessions: number;
  conversions: number | null;
  /** Chuyển đổi trên mỗi lượt truy cập (0–1). */
  cr: number | null;
  revenue: number | null;
}

export interface PageRow {
  name: string;
  sessions: number;
  /** Tỷ lệ thoát 0–1. */
  bounce: number | null;
  cr: number | null;
}

export interface QueryRow {
  name: string;
  clicks: number;
  prevClicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  /** Số lượt nhấp có thể thêm mỗi tháng (ước tính) nếu xử lý theo gợi ý. */
  gain: number | null;
}

/** Mô hình "chi bao nhiêu thu về khoảng bao nhiêu" của một phạm vi (cả tài khoản, một nền tảng hoặc một chiến dịch), khớp từ số liệu theo ngày. */
export interface BudgetModel {
  scope: "all" | "platform" | "campaign";
  label: string;
  /** Số ngày có chi tiêu đã dùng để khớp. */
  days: number;
  /** Chi trung bình mỗi ngày và giá trị (doanh thu hoặc chuyển đổi) trung bình mỗi ngày trong các ngày đó. */
  spend0: number;
  value0: number;
  /** Độ co giãn: gấp đôi chi thì giá trị nhân 2^b (b ≤ 1 = hiệu quả giảm dần). */
  b: number;
  /** true = b ước lượng từ dữ liệu (chi tiêu các ngày đủ khác nhau); false = dùng mức thận trọng mặc định. */
  fitted: boolean;
  /** Độ dao động của hiệu quả từng ngày (độ lệch chuẩn / trung bình của giá trị trên mỗi đồng chi). */
  cv: number;
  minDaily: number;
  maxDaily: number;
}

export type Block =
  | { type: "budget"; metric: "revenue" | "conversions"; models: BudgetModel[] }
  | { type: "campaigns"; rows: CampaignRow[]; days: number; /** Chi tối thiểu để đánh giá hiệu quả một chiến dịch (có = hiện cột Đánh giá). */ minSpend?: number }
  /** Đánh giá hiệu quả quảng cáo: tổng thể, từng nền tảng và mức chuẩn mặc định (giao diện cho người dùng đổi mức chuẩn rồi tính lại bằng `judge`). */
  | { type: "ad_verdict"; days: number; minSpend: number; bench: AdBench; total: AdTotals; platforms: AdTotals[] }
  /** "Dồn hay rải ngân sách": mọi chiến dịch có chi trong kỳ (giao diện phân loại bằng `planScale` theo biên lãi người dùng chọn). */
  | { type: "ad_scale"; days: number; rows: ScaleRow[] }
  | { type: "sources"; rows: SourceRow[]; days: number }
  | { type: "pages"; rows: PageRow[]; days: number }
  | { type: "queries"; rows: QueryRow[]; days: number }
  | { type: "bars"; key: "recent_videos"; points: { label: string; value: number; young: boolean }[]; baseline: number }
  | { type: "hbars"; key: "duration" | "weekday_videos" | "weekday_reach"; rows: { key: string; value: number; n: number; best: boolean }[]; baseline?: number }
  | { type: "line"; key: "weekly_reach" | "weekly_spend" | "weekly_sessions" | "weekly_clicks"; points: { label: string; value: number }[] }
  | { type: "videos"; key: "top" | "weak"; items: VideoItem[] }
  | { type: "platforms"; rows: PlatformRow[]; days: number };

/** Lưu ý về chất lượng dữ liệu (không đủ dữ liệu để phân tích phần nào đó). */
export interface ReportNote {
  kind: "few_videos" | "short_data" | "no_posts" | "no_revenue" | "no_conversions" | "no_position";
  params: Record<string, number>;
}

export interface InsightReport {
  profile: "youtube" | "social" | "ad" | "web" | "seo";
  /** Ngày mới nhất trong dữ liệu (yyyy-mm-dd). */
  asOf: string;
  tiles: Tile[];
  insights: Insight[];
  blocks: Block[];
  notes: ReportNote[];
}
