/** Thông tin thương hiệu, đổi ở đây là cập nhật toàn site. */
export const site = {
  name: "Cerno",
  tagline: "Biến dữ liệu thành dashboard đẹp, đặt tự do như bạn muốn",
  description:
    "Cắt, ghép, thêm chữ và xoá khoảng lặng cho video, tự viết caption bằng AI, rồi đăng hoặc hẹn giờ lên Facebook, YouTube, TikTok, Instagram và LinkedIn.",

  /**
   * Tiêu đề tab trình duyệt và mô tả mặc định, hai thứ tiếng. Máy chủ vẽ bản tiếng Việt; khi người dùng chọn tiếng Anh,
   * `I18nRoot` đổi sang bản tiếng Anh ngay trên trình duyệt (xem lib/i18n/head.ts). Nói đủ các nhóm tính năng của Cerno.
   */
  titles: {
    vi: "Cerno | Sửa video và đăng lên Facebook, YouTube, TikTok",
    en: "Cerno | Edit videos and post to Facebook, YouTube, TikTok",
  },
  descriptions: {
    vi: "Cắt, ghép, thêm chữ và xoá khoảng lặng cho video, tự viết caption bằng AI, rồi đăng hoặc hẹn giờ lên Facebook, YouTube, TikTok, Instagram và LinkedIn.",
    en: "Trim, join, add text and remove silence in your videos, write captions with AI, then post or schedule them to Facebook, YouTube, TikTok, Instagram and LinkedIn.",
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
    updated: "15/12/2026",
  },
};
