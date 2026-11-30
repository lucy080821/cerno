import type { Row } from "@dashboard/chart-engine";
import type { VerticalId } from "../registry";

/**
 * Việc cần làm theo từng subdomain (ad, social, digital). Mỗi việc chỉ mang SỐ LIỆU (`params`), câu chữ do giao diện soạn
 * từ mẫu cố định (components/vertical/todo-text.ts) để dịch được sang tiếng Anh.
 */
export type VTodoKind =
  | "connect_data" | "stale_data" | "missing_columns"
  | "ad_no_result" | "ad_roas_low" | "ad_cpa_up" | "ad_ctr_low"
  | "so_followers_loss" | "so_reach_drop" | "so_engagement_drop" | "so_no_posts"
  | "yt_no_upload" | "yt_underperform" | "yt_best"
  | "web_traffic_drop" | "web_bounce_up" | "web_conv_drop" | "web_source_drop" | "web_page_bounce"
  | "seo_clicks_drop" | "seo_near_page1" | "seo_low_ctr";

export type VTodoPriority = "data" | "high" | "medium" | "low";

export interface VTodo {
  /** Khoá ổn định (để nhớ việc đã xong): `<vertical>:<loại>:<đối tượng>`. */
  id: string;
  vertical: VerticalId;
  kind: VTodoKind;
  priority: VTodoPriority;
  /** Đối tượng của việc (tên chiến dịch, nền tảng, từ khóa, trang...). Lấy từ dữ liệu người dùng nên giao diện KHÔNG dịch. */
  subject?: string;
  params: Record<string, number | string>;
  /** Nơi bấm để xử lý (trang trong app). */
  href: string;
}

/** Ánh xạ vai (khoá của mẫu) → tên cột thật trong nguồn. */
export type RoleMap = Record<string, string | undefined>;

/** Dữ liệu một nguồn đã khớp với một hồ sơ, cùng mốc thời gian để mọi phát hiện dùng chung. */
export interface Ctx {
  vertical: VerticalId;
  rows: Row[];
  col: RoleMap;
  /** Nhãn tiếng Việt của từng vai (cho việc "thiếu cột"). */
  labels: Record<string, string>;
  /** Ngày mới nhất trong dữ liệu (yyyy-mm-dd): mọi khoảng so sánh tính lùi từ đây, vì báo cáo được tải theo đợt chứ không phải mỗi ngày. */
  dataMax: string;
  /** Hôm nay (yyyy-mm-dd, giờ Việt Nam). */
  today: string;
}

/** Một hồ sơ = một loại báo cáo nhận ra được (khớp theo vai của một mẫu) và cách phát hiện việc cho nó. */
export interface Profile {
  id: string;
  vertical: VerticalId;
  templateId: string;
  /** Vai chứa ngày dùng làm mốc thời gian. */
  dateRole: string;
  detect: (ctx: Ctx) => VTodo[];
  /** true = báo cáo theo ngày: dữ liệu cũ hơn 7 ngày thì chỉ nhắc tải báo cáo mới (youtube: danh sách video, không áp dụng). */
  checkStale: boolean;
}

export const PRIORITY_RANK: Record<VTodoPriority, number> = { data: 0, high: 1, medium: 2, low: 3 };
