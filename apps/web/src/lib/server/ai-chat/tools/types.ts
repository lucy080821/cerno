import type { QueryResult, QuerySpec } from "@dashboard/chart-engine";
import type { Visual } from "@/lib/ai-chat/visual";
import type { InsightReport } from "@/lib/verticals/insights";
import type { VerticalId } from "@/lib/verticals/registry";
import type { Prepared } from "@/lib/verticals/insights/video-deep";
import type { OrderProfit, ProductProfit, ProfitSummary } from "@/lib/profit/order-profit";
import type { SourceInfo } from "../sources";
import type { AnalysisStatus, PostItem } from "@/lib/publish/types";

/** Thư viện video + bài đăng của workspace (tính năng Đăng bài), cho công cụ media_library. */
export interface MediaData {
  videos: { id: string; title: string; note: string; tags: string[]; status: string; durationSec: number | null; width: number | null; height: number | null; createdAt: string; analysisStatus: AnalysisStatus }[];
  posts: PostItem[];
}

export interface ProfitData {
  /** Đơn trong khoảng ngày đã chọn. */
  orders: OrderProfit[];
  summary: ProfitSummary;
  /** Khoảng ngày của TOÀN BỘ dữ liệu. */
  dataMin: string | null;
  dataMax: string | null;
  /**
   * Ngành hàng của một sản phẩm (người bán đã chọn ở trang Sản phẩm và giá vốn, hoặc Cerno tự nhận diện theo tên); null khi không xác định được.
   * Thiếu hàm này (nguồn không hỗ trợ) thì profit_report không chia được theo ngành.
   */
  category?: (p: Pick<ProductProfit, "key" | "name" | "channels">) => ProductCategory | null;
}

/** Đường dẫn ngành đủ cấp (ngăn cách bằng " › ") kèm cách xác định. */
export interface ProductCategory {
  path: string;
  source: "chosen" | "suggested";
  platform: string;
}

export interface ToolDeps {
  query: (sourceId: string, spec: QuerySpec) => Promise<QueryResult>;
  /** Có khi nguồn đơn hàng được chọn; `range` null = toàn bộ thời gian. */
  profit?: (source: SourceInfo, range: { from: string; to: string } | null) => Promise<ProfitData>;
  /** Báo cáo phân tích kênh của một nguồn (subdomain social); cùng engine và số liệu với trang Phân tích kênh. Thiếu = công cụ channel_insights không có. */
  insights?: (source: SourceInfo, vertical: VerticalId) => Promise<InsightReport | null>;
  /** Subdomain đang hỏi (quyết định cách chọn hồ sơ phân tích của nguồn). */
  vertical?: VerticalId | null;
  /** Danh sách video đã chuẩn bị của một nguồn YouTube (cho video_performance); null nếu nguồn không phải danh sách video. */
  videos?: (source: SourceInfo) => Promise<Prepared | null>;
  /** Đọc thư viện video và bài đăng của workspace (qua RLS). Thiếu = công cụ media_library không có. */
  media?: () => Promise<MediaData>;
  /** Ngôn ngữ giao diện: số trên thẻ KPI được định dạng theo kiểu Việt hoặc kiểu Anh. */
  lang?: "vi" | "en";
}

export interface ToolResult {
  ok: boolean;
  /** Nội dung trả cho model (JSON gọn hoặc câu báo lỗi bắt đầu bằng "LỖI"). */
  content: string;
  /** Dòng trạng thái ngắn cho người dùng ("Đang tính doanh thu theo kênh..."). */
  status: string;
  /** Hình (biểu đồ / thẻ KPI) hiện cho người dùng trong tin trả lời; chỉ các công cụ show_* mới có. */
  visual?: Visual;
}
