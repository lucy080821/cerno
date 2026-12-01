import type { VerticalId } from "./registry";

/** Chữ của trang Cảnh báo theo từng subdomain (bản dịch ở `lib/i18n/en/apps.ts`). */
export interface AlertsCopy {
  desc: string;
  cardTitle: string;
  aside: string;
  placeholder: string;
  empty: string;
  noData: string;
}

const ECOM: AlertsCopy = {
  desc: "Nhận email khi doanh thu, lãi, tỷ lệ hủy hoặc hoàn trả của cửa hàng vượt ngưỡng, thay đổi bất thường hoặc không có dữ liệu mới. Cerno kiểm tra sau mỗi lần dữ liệu cập nhật.",
  cardTitle: "Cảnh báo của cửa hàng",
  aside: "theo dữ liệu bán hàng đa kênh",
  placeholder: "Ví dụ: báo khi lãi hôm nay dưới 500 nghìn · báo khi tỷ lệ hủy tuần này trên 10% · báo khi kênh nào lãi giảm hơn 20% so với tuần trước",
  empty: "Chưa có cảnh báo nào. Ở phần cài đặt bên dưới, mô tả điều bạn muốn được báo (ví dụ \"báo khi lãi hôm nay dưới 500 nghìn\"), AI sẽ dựng luật để bạn xác nhận.",
  noData: "",
};

export const ALERTS_COPY: Record<VerticalId, AlertsCopy> = {
  ecom: ECOM,
  ad: {
    desc: "Nhận email khi chi phí, chuyển đổi, CPA hay ROAS của chiến dịch quảng cáo vượt ngưỡng, thay đổi bất thường hoặc không có dữ liệu mới. Cerno kiểm tra sau mỗi lần dữ liệu cập nhật.",
    cardTitle: "Cảnh báo quảng cáo",
    aside: "theo dữ liệu quảng cáo của bạn",
    placeholder: "Ví dụ: báo khi chi phí hôm nay trên 2 triệu · báo khi chuyển đổi tuần này giảm hơn 30% · báo khi chiến dịch nào chi phí tăng bất thường",
    empty: "Chưa có cảnh báo nào. Ở phần cài đặt bên dưới, mô tả điều bạn muốn được báo (ví dụ \"báo khi chi phí quảng cáo hôm nay trên 2 triệu\"), AI sẽ dựng luật để bạn xác nhận.",
    noData: "Chưa có dữ liệu quảng cáo. Hãy tải báo cáo quảng cáo hoặc nối Google Sheet ở trang Nguồn dữ liệu rồi quay lại đây để tạo cảnh báo.",
  },
  social: {
    desc: "Nhận email khi lượt xem, người theo dõi, tiếp cận hay tương tác của kênh vượt ngưỡng, thay đổi bất thường hoặc không có dữ liệu mới. Cerno kiểm tra sau mỗi lần dữ liệu cập nhật.",
    cardTitle: "Cảnh báo của kênh",
    aside: "theo dữ liệu kênh của bạn",
    placeholder: "Ví dụ: báo khi lượt xem tuần này giảm hơn 30% · báo khi tương tác tăng bất thường · báo khi không có dữ liệu mới trong 48 giờ",
    empty: "Chưa có cảnh báo nào. Ở phần cài đặt bên dưới, mô tả điều bạn muốn được báo (ví dụ \"báo khi lượt xem tuần này giảm hơn 30%\"), AI sẽ dựng luật để bạn xác nhận.",
    noData: "Chưa có dữ liệu kênh. Hãy kết nối YouTube Analytics hoặc tải báo cáo mạng xã hội ở trang Nguồn dữ liệu rồi quay lại đây để tạo cảnh báo.",
  },
  digital: {
    desc: "Nhận email khi lượt truy cập, chuyển đổi, tỷ lệ thoát hay lượt nhấp từ Google vượt ngưỡng, thay đổi bất thường hoặc không có dữ liệu mới. Cerno kiểm tra sau mỗi lần dữ liệu cập nhật.",
    cardTitle: "Cảnh báo website",
    aside: "theo dữ liệu website của bạn",
    placeholder: "Ví dụ: báo khi lượt truy cập tuần này giảm hơn 20% · báo khi chuyển đổi hôm qua dưới 10 · báo khi trang nào lượt truy cập giảm bất thường",
    empty: "Chưa có cảnh báo nào. Ở phần cài đặt bên dưới, mô tả điều bạn muốn được báo (ví dụ \"báo khi lượt truy cập tuần này giảm hơn 20%\"), AI sẽ dựng luật để bạn xác nhận.",
    noData: "Chưa có dữ liệu website. Hãy tải báo cáo GA4 hoặc Search Console ở trang Nguồn dữ liệu rồi quay lại đây để tạo cảnh báo.",
  },
};

export const alertsCopy = (v: VerticalId | null | undefined): AlertsCopy => ALERTS_COPY[v ?? "ecom"];

/** Chữ của trang Báo cáo định kỳ theo từng subdomain (bản dịch ở `lib/i18n/en/apps.ts`). */
export interface ReportsCopy {
  desc: string;
  cardTitle: string;
  aside: string;
  /** Lời giới thiệu ở đầu danh sách: chủ (quản lý mọi người nhận) và thành viên (chỉ cho email của mình). */
  intro: string;
  introSelf: string;
}

export const REPORTS_COPY: Record<VerticalId, ReportsCopy> = {
  ecom: {
    desc: "Cerno gửi email tóm tắt kết quả bán hàng theo lịch: doanh thu, lãi, hủy/hoàn, kênh và sản phẩm tăng giảm, kèm biểu đồ.",
    cardTitle: "Báo cáo của cửa hàng",
    aside: "theo dữ liệu bán hàng đa kênh",
    intro: "Gửi báo cáo số liệu bán hàng của cửa hàng (doanh thu, lãi, hủy/hoàn, kênh, sản phẩm) qua email theo lịch. Mỗi người nhận có thể có yêu cầu riêng.",
    introSelf: "Đăng ký nhận báo cáo bán hàng của cửa hàng này qua email của chính bạn.",
  },
  ad: {
    desc: "Cerno gửi email tóm tắt hiệu quả quảng cáo theo lịch: chi phí, hiển thị, nhấp, chuyển đổi, CPA, ROAS và chiến dịch tăng giảm, kèm biểu đồ.",
    cardTitle: "Báo cáo quảng cáo",
    aside: "theo dữ liệu quảng cáo của bạn",
    intro: "Gửi báo cáo hiệu quả quảng cáo (chi phí, chuyển đổi, CPA, ROAS, chiến dịch) qua email theo lịch. Mỗi người nhận có thể có yêu cầu riêng.",
    introSelf: "Đăng ký nhận báo cáo quảng cáo qua email của chính bạn.",
  },
  social: {
    desc: "Cerno gửi email tóm tắt kết quả kênh theo lịch: lượt xem, người theo dõi, tiếp cận, tương tác và nội dung nổi bật, kèm biểu đồ.",
    cardTitle: "Báo cáo của kênh",
    aside: "theo dữ liệu kênh của bạn",
    intro: "Gửi báo cáo kênh (lượt xem, người theo dõi, tương tác, nội dung nổi bật) qua email theo lịch. Mỗi người nhận có thể có yêu cầu riêng.",
    introSelf: "Đăng ký nhận báo cáo kênh qua email của chính bạn.",
  },
  digital: {
    desc: "Cerno gửi email tóm tắt kết quả website theo lịch: lượt truy cập, chuyển đổi, tỷ lệ thoát, lượt nhấp từ Google và trang/từ khóa tăng giảm, kèm biểu đồ.",
    cardTitle: "Báo cáo website",
    aside: "theo dữ liệu website của bạn",
    intro: "Gửi báo cáo website (lượt truy cập, chuyển đổi, tỷ lệ thoát, từ khóa) qua email theo lịch. Mỗi người nhận có thể có yêu cầu riêng.",
    introSelf: "Đăng ký nhận báo cáo website qua email của chính bạn.",
  },
};

export const reportsCopy = (v: VerticalId | null | undefined): ReportsCopy => REPORTS_COPY[v ?? "ecom"];
