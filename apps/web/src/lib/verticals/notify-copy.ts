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
    noData: "Chưa có dữ liệu kênh. Hãy kết nối kênh YouTube hoặc tải báo cáo mạng xã hội ở trang Nguồn dữ liệu rồi quay lại đây để tạo cảnh báo.",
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
