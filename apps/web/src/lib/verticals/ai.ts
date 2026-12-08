import { SUGGESTIONS } from "@/lib/ai-chat/suggestions";
import { isPublishOnly, type VerticalId } from "./registry";

/**
 * Hỏi AI theo từng subdomain: lời giới thiệu, ô nhập và câu gợi ý ở màn hình trống (dịch ở lib/i18n/en/ai.ts). Bán hàng giữ nguyên bản
 * hiện có; các subdomain còn lại nói về số liệu của chính nó (quảng cáo, kênh mạng xã hội, website và SEO).
 */
export interface AiVerticalCopy {
  title: string;
  lead: string;
  placeholder: string;
  suggestions: readonly string[];
}

export const AI_COPY: Record<VerticalId, AiVerticalCopy> = {
  ecom: {
    title: "Bạn muốn biết điều gì về số liệu của mình?",
    lead: "Chọn nguồn dữ liệu ở khung nhập rồi hỏi bằng tiếng Việt. AI tự tra số liệu thật và trả lời dạng báo cáo: tóm tắt, số liệu chi tiết, phân tích và đề xuất hành động.",
    placeholder: "Hỏi về doanh thu, lãi lỗ, sản phẩm, kênh bán, chi phí…",
    suggestions: SUGGESTIONS,
  },
  ad: {
    title: "Bạn muốn biết điều gì về quảng cáo của mình?",
    lead: "Chọn báo cáo quảng cáo ở khung nhập rồi hỏi bằng tiếng Việt. AI tự tra số liệu thật (chi phí, CTR, CPA, ROAS theo chiến dịch và nền tảng) và trả lời dạng báo cáo kèm đề xuất tối ưu.",
    placeholder: "Hỏi về chi phí, CTR, CPA, ROAS, chiến dịch…",
    suggestions: [
      "Chiến dịch nào đang chi nhiều nhưng không ra chuyển đổi?",
      "So sánh ROAS và CPA giữa các nền tảng trong 30 ngày gần nhất.",
      "Nếu tôi chi 30 triệu trong 30 ngày thì thu về khoảng bao nhiêu?",
      "CPA tuần này tăng hay giảm so với tuần trước? Chiến dịch nào kéo lên?",
      "Nên chuyển bớt ngân sách từ chiến dịch nào sang chiến dịch nào?",
      "Chiến dịch nào có CTR thấp và cần đổi mẫu quảng cáo?",
      "Vẽ biểu đồ chi phí và doanh thu quảng cáo theo tuần.",
      "Hiện thẻ KPI: tổng chi phí, doanh thu quảng cáo, ROAS và CPA tháng này.",
    ],
  },
  social: {
    title: "Bạn muốn biết điều gì về kênh của mình?",
    lead: "Chọn dữ liệu kênh ở khung nhập rồi hỏi bằng tiếng Việt. AI tự tra số liệu thật (người theo dõi, tiếp cận, tương tác, video) và trả lời dạng báo cáo kèm đề xuất nội dung.",
    placeholder: "Hỏi về người theo dõi, tiếp cận, tương tác, video…",
    suggestions: [
      "Kênh nào đang tăng người theo dõi nhanh nhất tháng này?",
      "Tiếp cận và tương tác tuần này thay đổi thế nào so với tuần trước?",
      "Video nào có tỷ lệ tương tác cao nhất?",
      "Video dài hay ngắn thì có nhiều lượt xem hơn?",
      "Nền tảng nào cho tương tác tốt nhất trên mỗi bài đăng?",
      "Tôi nên làm tiếp chủ đề nào dựa trên các video tốt nhất?",
      "Vẽ biểu đồ lượt xem theo tháng đăng.",
      "Hiện thẻ KPI: số video, tổng lượt xem và tỷ lệ tương tác.",
    ],
  },
  digital: {
    title: "Bạn muốn biết điều gì về website của mình?",
    lead: "Chọn dữ liệu website ở khung nhập rồi hỏi bằng tiếng Việt. AI tự tra số liệu thật (lượt truy cập, tỷ lệ thoát, chuyển đổi, từ khóa) và trả lời dạng báo cáo kèm đề xuất cải thiện.",
    placeholder: "Hỏi về lượt truy cập, tỷ lệ thoát, từ khóa, chuyển đổi…",
    suggestions: [
      "Lượt truy cập tuần này thay đổi thế nào so với tuần trước? Nguồn nào gây ra?",
      "Trang nào có tỷ lệ thoát cao nhất và nhiều lượt truy cập?",
      "Từ khóa nào đang ở vị trí 8 đến 20 và đáng đẩy lên trang 1?",
      "Từ khóa nào hiển thị nhiều nhưng CTR thấp?",
      "Nguồn truy cập nào mang lại nhiều chuyển đổi nhất?",
      "Lượt nhấp từ Google tháng này so với tháng trước.",
      "Vẽ biểu đồ lượt truy cập theo ngày trong 30 ngày gần nhất.",
      "Hiện thẻ KPI: lượt truy cập, người dùng, tỷ lệ thoát và chuyển đổi.",
    ],
  },
};

/**
 * Subdomain chỉ còn Đăng bài (PUBLISH_ONLY): AI hỏi về quản lý media (thư viện video, lịch đăng, kết quả bài đăng).
 * Khi bật lại đầy đủ tính năng thì `aiCopy` tự quay về `AI_COPY.social`.
 */
export const MEDIA_COPY: AiVerticalCopy = {
  title: "Bạn muốn biết điều gì về video và lịch đăng của mình?",
  lead: "Hỏi bằng tiếng Việt. AI tự xem thư viện video và các bài đăng của bạn (lịch hẹn giờ, trạng thái, lỗi, lượt xem) rồi trả lời dạng báo cáo ngắn kèm đề xuất việc nên làm.",
  placeholder: "Hỏi về video, lịch đăng, bài lỗi, kết quả từng bài…",
  suggestions: [
    "Tuần này tôi có những bài nào đã hẹn giờ?",
    "Video nào trong thư viện chưa được đăng lên nền tảng nào?",
    "Có bài nào đăng lỗi không? Lỗi vì sao và nên xử lý thế nào?",
    "Bài nào đã đăng có nhiều lượt xem nhất?",
    "So sánh lượt xem và tương tác giữa Facebook, YouTube và TikTok.",
    "Lịch đăng 7 ngày tới của tôi còn trống ngày nào?",
    "Tôi đã đăng bao nhiêu bài trong 30 ngày qua, mỗi nền tảng bao nhiêu?",
    "Gợi ý kế hoạch đăng các video chưa đăng trong tuần tới.",
  ],
};

export const aiCopy = (v: VerticalId | null | undefined): AiVerticalCopy => (isPublishOnly(v) ? MEDIA_COPY : AI_COPY[v ?? "ecom"]);
