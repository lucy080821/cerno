import type { VerticalId } from "./registry";

/** Nội dung trang chủ riêng của từng vertical (ad, social, digital). Mọi chữ ở đây cần bản dịch trong lib/i18n/en/apps.ts. */
export interface VerticalCopy {
  headline: string;
  lead: string;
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
    sources: [
      { name: "YouTube", what: "Kết nối bằng link kênh để lấy số liệu công khai, hoặc xuất bảng video từ YouTube Studio." },
      { name: "Facebook, Instagram", what: "Xuất số liệu theo ngày từ Meta Business Suite (CSV hoặc Excel)." },
      { name: "TikTok", what: "Xuất số liệu theo ngày hoặc theo video từ TikTok Studio." },
    ],
    tip: "Nhiều nền tảng thì thêm cột Nền tảng vào file để so sánh trên cùng một dashboard.",
    extra: {
      title: "Kết nối kênh YouTube bằng link",
      body: "Dán link kênh (ví dụ youtube.com/@tenkenh). Cerno lấy số liệu công khai của các video (lượt xem, thích, bình luận, thời lượng) và tự cập nhật mỗi ngày. Không cần đăng nhập thêm.",
      href: "/sources",
      cta: "Kết nối kênh YouTube",
      kind: "youtube",
    },
  },
  digital: {
    headline: "Website và SEO trong một dashboard",
    lead: "Lượt truy cập, người dùng, tỷ lệ thoát, chuyển đổi và từ khóa từ Google Analytics 4 và Search Console, không cần tự ghép số liệu.",
    sources: [
      { name: "Google Analytics 4", what: "Tải báo cáo hoặc Khám phá có chiều Ngày và Nguồn truy cập, dạng CSV hoặc Excel." },
      { name: "Google Search Console", what: "Xuất báo cáo Hiệu suất (Excel). Sheet Ngày dùng được ngay; muốn xem từ khóa theo ngày hãy xuất qua Looker Studio hoặc BigQuery." },
      { name: "Email marketing", what: "Xuất báo cáo chiến dịch (lượt gửi, mở, nhấp) thành CSV rồi tải lên như dữ liệu bất kỳ." },
    ],
    tip: "Cột nào không có thì cứ bỏ trống: Cerno chỉ hiện các biểu đồ có đủ dữ liệu.",
  },
};
