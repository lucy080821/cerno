/** Chữ khung trang Phân tích theo từng subdomain (bản dịch ở lib/i18n/en/insights.ts). */
export type InsightVertical = "social" | "ad" | "digital";

export interface InsightCopy {
  title: string;
  desc: string;
  emptyTitle: string;
  emptyBody: string;
  emptyCta: string;
  method: string;
}

export const INSIGHT_COPY: Record<InsightVertical, InsightCopy> = {
  social: {
    title: "Phân tích kênh",
    desc: "Điều đáng biết từ số liệu kênh của bạn: xu hướng, nội dung nào hiệu quả, nên đăng khi nào, kèm việc nên thử.",
    emptyTitle: "Chưa có dữ liệu kênh để phân tích",
    emptyBody: "Kết nối kênh YouTube bằng link, hoặc tải số liệu theo ngày từ Facebook, TikTok, Instagram (cần các cột Ngày, Nền tảng, Tiếp cận, Tương tác). Cerno sẽ tự tìm xu hướng, nội dung hiệu quả và thời điểm đăng tốt.",
    emptyCta: "Thêm dữ liệu kênh",
    method: "Cách tính: so sánh trung vị (không bị lệch bởi vài video trúng), chỉ dùng video đã đăng từ 3 tuần trở lên và chỉ nêu nhận định khi mỗi nhóm có đủ mẫu. Đây là mối liên hệ trong dữ liệu của bạn, chưa chắc là nguyên nhân: hãy thử rồi đo lại. Số liệu cập nhật khi bạn tải dữ liệu mới.",
  },
  ad: {
    title: "Phân tích chi tiêu quảng cáo",
    desc: "Tiền quảng cáo đang đi đâu, chiến dịch nào nên giảm hoặc tăng, và ước lượng kết quả theo ngân sách, kèm việc nên thử.",
    emptyTitle: "Chưa có báo cáo quảng cáo để phân tích",
    emptyBody: "Tải báo cáo theo ngày từ Meta, Google, TikTok hoặc Shopee Ads (cần các cột Ngày, Chiến dịch, Chi phí; thêm Doanh thu và Chuyển đổi để có đủ nhận định). Cerno sẽ chỉ ra tiền đang thất thoát ở đâu và nên dồn ngân sách sang đâu.",
    emptyCta: "Tải báo cáo quảng cáo",
    method: "Cách tính: so sánh kỳ gần nhất với kỳ liền trước cùng độ dài, tính lùi từ ngày mới nhất trong dữ liệu. Các khoản \"có thể thêm\" và mục ước lượng theo ngân sách là ước tính kèm giả định ghi rõ (hiệu quả thường giảm khi tăng ngân sách), không phải cam kết: hãy thử từng bước nhỏ rồi đo lại. Số liệu cập nhật khi bạn tải báo cáo mới.",
  },
  digital: {
    title: "Phân tích website và SEO",
    desc: "Nguồn truy cập nào đáng đầu tư, trang nào đang để mất khách, từ khoá nào đẩy lên được, kèm số lượt có thể thêm và việc nên thử.",
    emptyTitle: "Chưa có báo cáo website hoặc Search Console để phân tích",
    emptyBody: "Tải báo cáo theo ngày từ Google Analytics 4 (cột Ngày, Lượt truy cập; thêm Nguồn, Trang, Chuyển đổi) hoặc Search Console (Ngày, Từ khoá, Lượt nhấp, Lượt hiển thị, Vị trí). Cerno sẽ tìm nơi đang để mất khách và cơ hội tăng lượt nhấp.",
    emptyCta: "Tải báo cáo website",
    method: "Cách tính: so sánh kỳ gần nhất với kỳ liền trước cùng độ dài, tính lùi từ ngày mới nhất trong dữ liệu. Số lượt nhấp có thể thêm của từ khoá tính theo tỷ lệ nhấp phổ biến ở từng vị trí tìm kiếm nên chỉ là ước tính. Đây là mối liên hệ trong dữ liệu của bạn, chưa chắc là nguyên nhân: hãy thử rồi đo lại. Số liệu cập nhật khi bạn tải báo cáo mới.",
  },
};

export const isInsightVertical = (v: unknown): v is InsightVertical => v === "social" || v === "ad" || v === "digital";
