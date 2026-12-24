/**
 * Hạn mức mềm của bản miễn phí. Dùng chung cho code kiểm tra và trang Điều khoản, để con số công bố
 * luôn khớp thực tế. (Số dashboard tối đa còn được ép ở DB bằng trigger trong migration 0004: nhớ đổi cả hai.)
 */
export const MAX_DASHBOARDS_PER_WORKSPACE = 20;
/** Số nguồn dữ liệu tối đa của gói MIỄN PHÍ (gói Trả phí: `PLAN_LIMITS.paid.maxSources`). */
export const MAX_SOURCES_PER_WORKSPACE = 5;
/**
 * Tổng số dòng dữ liệu đã đồng bộ tối đa của MỘT workspace (cộng mọi nguồn). Giữ cơ sở dữ liệu miễn phí (500 MB) không bị
 * vài nguồn lớn chiếm hết. Nguồn vượt hạn mức bị cắt bớt khi đồng bộ và có thông báo.
 */
export const MAX_ROWS_PER_WORKSPACE = 300_000;

/**
 * Gói của workspace (cột `workspaces.plan`, migration 0014). Chưa có thanh toán: đổi gói bằng tay trong DB.
 * Đây là NGUỒN DUY NHẤT của mọi hạn mức báo cáo/cảnh báo: API kiểm theo bảng này và giao diện đọc cùng bảng (qua `lib/plan.ts`).
 */
export type Plan = "free" | "paid";

export interface PlanLimits {
  label: string;
  /** Số người nhận báo cáo email tối đa cho MỘT dashboard. */
  reportSubscriptions: number;
  /** Tần suất báo cáo được phép. */
  reportFrequencies: readonly ("daily" | "weekly" | "monthly")[];
  /** AI viết phân tích trong báo cáo (kèm yêu cầu riêng của người nhận). Không có thì báo cáo chỉ gồm bảng số và ảnh. */
  aiReports: boolean;
  /** Dùng Claude (AI nâng cao) cho Hỏi AI, khung chat, tạo luật bằng AI, mẫu... Gói không có Claude chỉ dùng Groq miễn phí. */
  claude: boolean;
  /** Số lượt Claude mỗi NGÀY cho một người; 0 = không có Claude. */
  claudeDaily: number;
  /** Số lượt Claude mỗi THÁNG cho một người; 0 = không có Claude. */
  claudeMonthly: number;
  /** Số luật cảnh báo tối đa cho MỘT dashboard. */
  alertRules: number;
  /** Loại điều kiện cảnh báo được phép (per_group = theo từng nhóm). */
  alertTypes: readonly ("threshold" | "change" | "anomaly" | "per_group" | "stale")[];
  channels: readonly ("email" | "telegram")[];
  /** Số luật cảnh báo tối đa được bật Telegram, tính trên cả workspace (mọi dashboard + cảnh báo theo cửa hàng). */
  telegramAlertRules: number;
  /** Số đăng ký báo cáo tối đa được bật Telegram, tính trên cả workspace. */
  telegramReports: number;
  /** Số lần tạo luật bằng AI mỗi THÁNG cho mỗi người; null = không giới hạn. */
  aiAlertParsePerMonth: number | null;
  /** Số email báo cáo + cảnh báo tối đa mỗi NGÀY cho một workspace. */
  mailsPerDay: number;
  /** Số nguồn dữ liệu tối đa của một workspace (Google Sheets, file tải lên, YouTube... cộng lại). */
  maxSources: number;
  /** Số KÊNH trong một workspace. Một kênh là nhóm tài khoản của cùng một thương hiệu trên nhiều nền tảng (Fanpage + YouTube + TikTok + Instagram + LinkedIn, mỗi nền tảng tối đa một tài khoản). */
  maxChannels: number;
  /** Tổng dung lượng media (video, ảnh, bản có phụ đề) lưu trong thư viện của một workspace, tính bằng byte. */
  storageBytes: number;
  /** Số PHÚT âm thanh mỗi tháng được nhận dạng lời thoại bằng key dùng chung của Cerno (cả workspace). Người có key riêng không bị tính. */
  sttMinutes: number;
  /** AI nghe tối đa bấy nhiêu GIÂY đầu của mỗi video. */
  sttVideoSeconds: number;
  /** Số bài đăng/hẹn giờ tối đa trong MỘT ngày (giờ VN) của cả workspace. Con số tạm, chưa chốt. */
  postsPerDay: number;
  /** AI viết caption/đọc video bằng key của Cerno (không cần người dùng tự gắn key). Dùng chung hạn mức lượt Claude (claudeDaily/claudeMonthly). */
  cernoAi: boolean;
  /** Tách video dài thành nhiều Short (AI chọn đoạn hay, đổi khung 9:16). */
  repurpose: boolean;
  /** Gói không có `repurpose` vẫn được tách THỬ bấy nhiêu video (tính trọn đời workspace), Short tạo ra có dấu Cerno. */
  repurposeTrial: number;
  /** Gợi ý ý tưởng và viết kịch bản từ thư viện + số liệu của kênh. */
  ideas: boolean;
  /** Dịch phụ đề sang ngôn ngữ khác. */
  translateSubs: boolean;
  /** Số kịch bản định giá được LƯU cho cả workspace (hộp thoại "Thử thay đổi"). */
  savedScenarios: number;
  /** So sánh lãi từng sản phẩm giữa kỳ này và kỳ trước (trang Sản phẩm / SKU). */
  profitCompare: boolean;
  /** "Tiền đang rò rỉ": gom các khoản mất tiền theo nguyên nhân và sản phẩm (trang Lãi lỗ). */
  leakDetection: boolean;
  /** "Giá bán để đạt biên lãi mong muốn": tính giá bán theo biên lãi mục tiêu (trang Sản phẩm). */
  smartPricing: boolean;
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    label: "Miễn phí",
    reportSubscriptions: 1,
    reportFrequencies: ["weekly"],
    aiReports: false,
    claude: false,
    claudeDaily: 0,
    claudeMonthly: 0,
    alertRules: 2,
    alertTypes: ["threshold", "change"],
    channels: ["email", "telegram"],
    telegramAlertRules: 1,
    telegramReports: 1,
    aiAlertParsePerMonth: 5,
    mailsPerDay: 30,
    maxSources: MAX_SOURCES_PER_WORKSPACE,
    maxChannels: 1,
    storageBytes: 300 * MB,
    sttMinutes: 60,
    sttVideoSeconds: 600,
    postsPerDay: 10,
    cernoAi: false,
    repurpose: false,
    repurposeTrial: 2,
    ideas: false,
    translateSubs: false,
    savedScenarios: 3,
    profitCompare: false,
    leakDetection: false,
    smartPricing: false,
  },
  paid: {
    label: "Trả phí",
    reportSubscriptions: 20,
    reportFrequencies: ["daily", "weekly", "monthly"],
    aiReports: true,
    claude: true,
    claudeDaily: 30,
    claudeMonthly: 300,
    alertRules: 30,
    alertTypes: ["threshold", "change", "anomaly", "per_group", "stale"],
    channels: ["email", "telegram"],
    telegramAlertRules: Number.POSITIVE_INFINITY, // không giới hạn riêng: chỉ bị chặn bởi tổng số luật của gói
    telegramReports: Number.POSITIVE_INFINITY,
    aiAlertParsePerMonth: null,
    mailsPerDay: 200,
    maxSources: 30,
    maxChannels: 5,
    storageBytes: 20 * GB,
    sttMinutes: 600,
    sttVideoSeconds: 7200,
    postsPerDay: 100,
    cernoAi: true,
    repurpose: true,
    repurposeTrial: 0,
    ideas: true,
    translateSubs: true,
    savedScenarios: 100,
    profitCompare: true,
    leakDetection: true,
    smartPricing: true,
  },
};

/**
 * Giá gói Trả phí: MỘT giá cố định cho mỗi workspace (không tính theo số người dùng hay mức dùng). CHƯA có thanh toán trực tuyến:
 * nâng cấp thủ công sau khi liên hệ (xem trang /upgrade). Đổi giá ở đây là cập nhật trang giới thiệu, trang /upgrade và dữ liệu có cấu trúc.
 */
export const PLAN_PRICE = { paidMonthlyVnd: 199_000, currency: "VND" } as const;

/**
 * Quyền lợi dự kiến của gói Trả phí mà code CHƯA áp dụng: hiện mọi workspace vẫn dùng chung hạn mức của gói Miễn phí cho các mục này
 * (số dashboard, số dòng, lượt AI, lịch sử phiên bản). Trang /upgrade ghi rõ là "sắp áp dụng". Khi code kiểm hạn mức theo gói
 * cho từng mục thì chuyển giá trị vào `PlanLimits`/`PLAN_LIMITS` và bỏ khỏi bảng này.
 */
export const PLANNED_PAID = {
  dashboards: 100,
  rows: 1_000_000,
  autoRevisions: 100,
  namedRevisions: 50,
} as const;

/** Lịch sử phiên bản hiện có (DB giữ bao nhiêu bản tự động và mốc đặt tên, migration 0024). */
export const REVISIONS_FREE = { auto: 20, named: 20 } as const;

/**
 * Đăng bài (subdomain social, migration 0036). Mỗi OBJECT trên Storage ≤ `MAX_STORAGE_OBJECT_BYTES` (50 MB = `file_size_limit` của bucket
 * `social-videos`, cũng là giới hạn cứng của gói Free Supabase); video lớn hơn được tải thành nhiều phần 45 MB (`lib/publish/parts.ts`),
 * nên một video tối đa `MAX_VIDEO_BYTES`. Lưu ý gói Free chỉ có 1 GB dung lượng Storage cho cả dự án. Số video khớp trigger `limit_social_videos`.
 */
export const MAX_STORAGE_OBJECT_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
export const MAX_SOCIAL_VIDEOS = 500;
/** Thư viện ảnh của trang Đăng bài: tối đa 500 ảnh/workspace (đếm riêng với video, migration 0040), mỗi ảnh JPEG ≤ 10 MB. */
export const MAX_SOCIAL_IMAGES = 500;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
