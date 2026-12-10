import type { VerticalId } from "./registry";

/** Nội dung trang chủ riêng của từng vertical (ad, social, digital). Mọi chữ ở đây cần bản dịch trong lib/i18n/en/apps.ts. */
/**
 * Trang giới thiệu của subdomain đang TẠM CHỈ CÒN Đăng bài (PUBLISH_ONLY ở registry): thay cho VERTICAL_COPY, các bước và khối "mẫu dashboard".
 * Chỉ ghi những gì có thật ở trang /publish.
 */
export const PUBLISH_COPY: Partial<Record<VerticalId, { headline: string; lead: string; features: { title: string; body: string }[]; steps: { title: string; body: string }[] }>> = {
  social: {
    headline: "Đăng một video lên Facebook, YouTube và TikTok",
    lead: "Tải video (ngắn hoặc dài) một lần, viết caption, chọn giờ rồi Cerno đăng lên Facebook, YouTube, TikTok, Instagram và LinkedIn giúp bạn.",
    features: [
      { title: "Một video, ba nền tảng", body: "Soạn riêng tiêu đề, caption và quyền xem cho từng nền tảng rồi đăng cùng lúc." },
      { title: "Hẹn giờ đăng", body: "Đặt lịch theo giờ Việt Nam, xem trên lịch và kéo bài sang ngày khác khi cần đổi." },
      { title: "AI gợi ý caption từ lời thoại", body: "Cerno nghe lời thoại trong video để gợi ý tiêu đề, mô tả và câu mở đầu. Bạn dùng khóa AI của chính mình." },
      { title: "Hỏi AI về video và lịch đăng", body: "Hỏi bằng tiếng Việt: bài nào đã hẹn giờ, video nào chưa đăng, bài nào lỗi và bài nào được xem nhiều nhất." },
      { title: "Phụ đề và ảnh bìa", body: "Tạo phụ đề tự động và in vào video, chọn một khung hình hoặc tải ảnh bìa riêng." },
    ],
    steps: [
      { title: "Kết nối tài khoản", body: "Cấp quyền đăng cho Trang Facebook, kênh YouTube và tài khoản TikTok của bạn. Chỉ cần làm một lần." },
      { title: "Tải video lên", body: "Video nằm trong thư viện của bạn. Tải một lần, đăng lên nhiều nền tảng." },
      { title: "Soạn bài và đăng", body: "Viết caption cho từng nền tảng, đăng ngay hoặc hẹn giờ, rồi theo dõi trạng thái trong lịch đăng." },
    ],
  },
};

export interface VerticalCopy {
  headline: string;
  lead: string;
  /** Tính năng chính của ứng dụng này (chỉ ghi những gì đã có thật). */
  features: { title: string; body: string }[];
  /** Dữ liệu lấy từ đâu và cần xuất gì. */
  sources: { name: string; what: string }[];
  /** Lưu ý ngắn dưới danh sách nguồn. */
  tip: string;
  /** Khối nổi bật tuỳ vertical (đường dẫn trong app + nhãn nút). */
  extra?: { title: string; body: string; href: string; cta: string; kind: "youtube" | "link" };
}

export const VERTICAL_COPY: Partial<Record<VerticalId, VerticalCopy>> = {
  ad: {
    headline: "Báo cáo quảng cáo của bạn, trên một màn hình",
    lead: "Gộp báo cáo xuất từ Meta, Google, TikTok và Shopee Ads để thấy chi phí, CTR, CPA và ROAS theo nền tảng, chiến dịch và theo tuần.",
    features: [
      { title: "Chỉ ra tiền đang thất thoát", body: "Chiến dịch chi nhiều mà không ra chuyển đổi hoặc thu về ít hơn chi, kèm số tiền cụ thể." },
      { title: "Gợi ý chuyển ngân sách", body: "Nên chuyển bao nhiêu từ chiến dịch kém sang chiến dịch tốt, với ước tính đã chiết khấu cho thận trọng." },
      { title: "Ước lượng theo ngân sách", body: "Nhập số tiền và số ngày, xem kết quả dự kiến theo khoảng thấp đến cao kèm mức tin cậy." },
      { title: "Báo cáo và cảnh báo qua email", body: "Báo cáo hằng tuần, cảnh báo khi chi phí hoặc ROAS đổi bất thường; hỏi AI về chiến dịch bằng tiếng Việt." },
    ],
    sources: [
      { name: "Meta Ads (Facebook, Instagram)", what: "Xuất báo cáo chiến dịch, chia theo Ngày, dạng CSV hoặc Excel." },
      { name: "Google Ads", what: "Tải báo cáo chiến dịch, phân đoạn theo Ngày, dạng CSV." },
      { name: "TikTok Ads", what: "Xuất báo cáo, chọn chiều Ngày và Chiến dịch." },
      { name: "Shopee Ads", what: "Tải báo cáo quảng cáo theo ngày từ Kênh Người Bán." },
    ],
    tip: "Mỗi nền tảng xuất một file riêng. Thêm cột Nền tảng (Meta, Google, TikTok, Shopee) rồi dán các file vào cùng một bảng để so sánh; hoặc tải từng file thành một nguồn riêng.",
    extra: {
      title: "Đưa chi phí quảng cáo vào lãi từng đơn",
      body: "Nếu bạn bán trên Shopee hoặc TikTok Shop, tải báo cáo chi phí theo ngày ở trang Chi phí. Cerno chia chi phí cho các đơn trong ngày và trừ vào lãi thật của từng đơn.",
      href: "/costs",
      cta: "Mở trang Chi phí",
      kind: "link",
    },
  },
  social: {
    headline: "Theo dõi kênh mạng xã hội của bạn",
    lead: "Xem tăng trưởng người theo dõi, tiếp cận, tương tác và video tốt nhất của Facebook, TikTok, Instagram và YouTube trong một dashboard.",
    features: [
      { title: "Nhận định về kênh của bạn", body: "Xu hướng, video nổi bật, độ dài và ngày đăng hiệu quả, kiểu tiêu đề đáng thử, đều kèm số liệu." },
      { title: "Phân tích sâu từng video", body: "Hỏi AI vì sao một video chạy tốt, từ khóa nào đi cùng video hiệu quả, và nên thử gì tiếp theo." },
      { title: "Kết nối YouTube", body: "Lấy số liệu công khai từ link kênh, hoặc kết nối YouTube Analytics để có thêm nguồn truy cập, tỷ lệ xem." },
      { title: "Báo cáo và cảnh báo qua email", body: "Báo cáo tuần kèm nhận định, cảnh báo khi người theo dõi hay lượt xem giảm bất thường." },
    ],
    sources: [
      { name: "YouTube", what: "Kết nối YouTube Analytics (đăng nhập Google, chỉ đọc) hoặc xuất bảng video từ YouTube Studio." },
      { name: "Facebook, Instagram", what: "Xuất số liệu theo ngày từ Meta Business Suite (CSV hoặc Excel)." },
      { name: "TikTok", what: "Xuất số liệu theo ngày hoặc theo video từ TikTok Studio." },
    ],
    tip: "Nhiều nền tảng thì thêm cột Nền tảng vào file để so sánh trên cùng một dashboard.",
  },
  digital: {
    headline: "Website và SEO trong một dashboard",
    lead: "Lượt truy cập, người dùng, tỷ lệ thoát, chuyển đổi và từ khóa từ Google Analytics 4 và Search Console, không cần tự ghép số liệu.",
    features: [
      { title: "Từ khóa sắp lên trang đầu", body: "Những từ khóa đang ở vị trí 7 đến 20 và số lượt nhấp có thể thêm mỗi tháng nếu lên top." },
      { title: "Trang làm khách thoát", body: "Trang nhiều truy cập mà tỷ lệ thoát cao hơn mức trung bình, kèm số khách rời đi nhiều hơn bình thường." },
      { title: "Nguồn truy cập đáng đầu tư", body: "Nguồn nhỏ nhưng mỗi lượt giá trị cao, nguồn lớn nhưng hiệu quả thấp, với số có thể thêm." },
      { title: "Báo cáo và cảnh báo qua email", body: "Báo cáo hằng tuần, cảnh báo khi lượt truy cập hay lượt nhấp giảm bất thường; hỏi AI về website." },
    ],
    sources: [
      { name: "Google Analytics 4", what: "Tải báo cáo hoặc Khám phá có chiều Ngày và Nguồn truy cập, dạng CSV hoặc Excel." },
      { name: "Google Search Console", what: "Xuất báo cáo Hiệu suất (Excel). Sheet Ngày dùng được ngay; muốn xem từ khóa theo ngày hãy xuất qua Looker Studio hoặc BigQuery." },
      { name: "Email marketing", what: "Xuất báo cáo chiến dịch (lượt gửi, mở, nhấp) thành CSV rồi tải lên như dữ liệu bất kỳ." },
    ],
    tip: "Cột nào không có thì cứ bỏ trống: Cerno chỉ hiện các biểu đồ có đủ dữ liệu.",
  },
};
