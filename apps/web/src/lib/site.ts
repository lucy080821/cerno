/** Thông tin thương hiệu, đổi ở đây là cập nhật toàn site. */
export const site = {
  name: "Cerno",
  tagline: "Biến dữ liệu thành dashboard đẹp, đặt tự do như bạn muốn",
  description:
    "Kết nối Google Sheets hoặc file đơn hàng, thiết kế dashboard kéo-thả tự do, xem lãi từng đơn, nhận báo cáo và cảnh báo qua email, hỏi AI trên dữ liệu của bạn. Chia sẻ bằng link hoặc nhúng vào website.",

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
