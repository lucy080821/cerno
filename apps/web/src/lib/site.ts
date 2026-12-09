/** Thông tin thương hiệu, đổi ở đây là cập nhật toàn site. */
export const site = {
  name: "Cerno",
  tagline: "Biến dữ liệu thành dashboard đẹp, đặt tự do như bạn muốn",
  description:
    "Kết nối Google Sheets hoặc file đơn hàng, thiết kế dashboard kéo-thả tự do, xem lãi từng đơn, nhận báo cáo và cảnh báo qua email hoặc Telegram, hỏi AI trên dữ liệu của bạn, lên lịch đăng video lên Facebook, YouTube và TikTok. Chia sẻ bằng link hoặc nhúng vào website.",

  /**
   * Tiêu đề tab trình duyệt và mô tả mặc định, hai thứ tiếng. Máy chủ vẽ bản tiếng Việt; khi người dùng chọn tiếng Anh,
   * `I18nRoot` đổi sang bản tiếng Anh ngay trên trình duyệt (xem lib/i18n/head.ts). Nói đủ các nhóm tính năng của Cerno.
   */
  titles: {
    vi: "Cerno | Lãi từng đơn, dashboard, báo cáo, AI và đăng bài",
    en: "Cerno | Order profit, dashboards, reports, AI and posting",
  },
  descriptions: {
    vi: "Kết nối Google Sheets hoặc file đơn hàng, thiết kế dashboard kéo-thả tự do, xem lãi từng đơn, nhận báo cáo và cảnh báo qua email hoặc Telegram, hỏi AI trên dữ liệu của bạn, lên lịch đăng video lên Facebook, YouTube và TikTok. Chia sẻ bằng link hoặc nhúng vào website.",
    en: "Connect Google Sheets or order files, design free-form dashboards, see profit per order, get reports and alerts by email or Telegram, ask AI about your data, and schedule videos to Facebook, YouTube and TikTok. Share by link or embed in your website.",
  },

  /**
   * Thông tin hiển thị trên Chính sách quyền riêng tư và Điều khoản. Đặt bằng biến môi trường (trước khi build),
   * nếu chưa đặt thì trang hiện dòng nhắc rõ ràng để không vô tình công bố thiếu thông tin liên hệ.
   */
  legal: {
    operator: process.env.NEXT_PUBLIC_OPERATOR_NAME || "[điền tên đơn vị vận hành: NEXT_PUBLIC_OPERATOR_NAME]",
    contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "[điền email liên hệ: NEXT_PUBLIC_CONTACT_EMAIL]",
    /** Số điện thoại liên hệ (tuỳ chọn): chỉ hiện khi đã đặt NEXT_PUBLIC_OPERATOR_PHONE. */
    phone: (process.env.NEXT_PUBLIC_OPERATOR_PHONE || "").trim(),
    updated: "24/11/2026",
  },
};
