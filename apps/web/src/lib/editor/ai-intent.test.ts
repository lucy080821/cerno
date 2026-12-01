import { describe, expect, it } from "vitest";
import { hasDataIntent, hasInsightIntent, hasToolIntent, wantsData, wantsInsights, wantsTools } from "./ai-intent";

describe("hasToolIntent: câu phân tích thuần tuý không cần công cụ", () => {
  it("câu hỏi phân tích (như trong ảnh lỗi) KHÔNG cần công cụ", () => {
    for (const q of [
      "chỉ số engaged view rate của các video short hiện tại tốt chưa? các video nào đang làm tốt",
      "Tóm tắt nhanh dashboard này.",
      "Có điểm bất thường nào trong dữ liệu không?",
      "Kênh nào đóng góp nhiều nhất?",
      "Doanh thu tháng này so với tháng trước thế nào?",
      "tại sao lượt xem giảm?",
      "video nổi bật nhất tuần này là gì?",
      "tóm tắt lại giúp mình",
    ]) {
      expect(hasToolIntent(q), q).toBe(false);
    }
  });

  it("lệnh vẽ/thêm/sửa/lọc cần công cụ", () => {
    for (const q of [
      "vẽ thử 1 pie chart trên khung chat show tỷ lệ view của các video theo từng tháng",
      "Thêm biểu đồ tròn doanh thu theo khu vực.",
      "Tắt đường lưới và bật nhãn dữ liệu cho chart đang chọn.",
      "Chỉ xem dữ liệu quý 2",
      "xoá widget này đi",
      "đổi màu cột sang đỏ",
      "lọc theo kênh Shorts",
      "pie chart tỷ lệ view theo tháng đi",
      "bar chart doanh thu theo khu vực",
      "Draw a pie chart of views per month",
    ]) {
      expect(hasToolIntent(q), q).toBe(true);
    }
  });

  it("không bắt nhầm từ chứa vần giống động từ", () => {
    // "hiện" không còn là động từ lệnh; "tốt hơn", "bỏ qua"... chỉ khớp khi là từ trọn vẹn.
    expect(hasToolIntent("hiện tại thế nào")).toBe(false);
    expect(hasToolIntent("thêmbớt")).toBe(false);
    expect(hasToolIntent("điểm đặc biệt")).toBe(false);
  });
});

describe("wantsTools: câu xác nhận ngắn", () => {
  it("'ok làm đi' sau một đề xuất vẽ/sửa thì cần công cụ", () => {
    expect(wantsTools(["vẽ pie chart view theo tháng", "ok làm đi"])).toBe(true);
    expect(wantsTools(["đồng ý"])).toBe(false); // không có gì để đồng ý
    expect(wantsTools(["video nào tốt nhất?", "ok"])).toBe(false);
  });

  it("câu dài không được coi là xác nhận", () => {
    const long = "ok " + "bạn nhận xét giúp mình kỹ hơn về xu hướng lượt xem của kênh này trong ba tháng gần nhất nhé";
    expect(wantsTools(["vẽ chart", long])).toBe(false);
  });

  it("rỗng thì không cần công cụ", () => {
    expect(wantsTools([])).toBe(false);
    expect(wantsTools(["   "])).toBe(false);
  });
});

describe("wantsData: câu hỏi cần AI tự tính số liệu", () => {
  it("nhận diện câu so sánh/xếp hạng/tách theo nhóm", () => {
    for (const q of [
      "Compare Short and Long on Engaged views.",
      "So sánh Shopee và TikTok Shop về Doanh thu.",
      "Doanh thu nhiều nhất ở Kênh nào?",
      "Lượt xem trung bình mỗi video là bao nhiêu?",
      "Tổng đơn hủy theo tháng",
    ]) {
      expect(hasDataIntent(q), q).toBe(true);
    }
  });

  it("câu không đòi số liệu thì không nhận", () => {
    for (const q of ["Chào bạn", "Tóm tắt nhanh dashboard này.", "tại sao lượt xem giảm?"]) {
      expect(hasDataIntent(q), q).toBe(false);
    }
  });

  it("câu xác nhận kế thừa ý định của câu trước", () => {
    expect(wantsData(["so sánh Short và Long", "ok làm đi"])).toBe(true);
    expect(wantsData(["chào bạn", "ok"])).toBe(false);
    expect(wantsData([])).toBe(false);
  });
});

describe("wantsInsights: câu hỏi cần bản phân tích kênh", () => {
  it("nhận câu về xu hướng, nên làm gì, từ khoá, độ dài, ngày đăng, nền tảng", () => {
    for (const q of [
      "Tôi nên làm nội dung gì tiếp theo?",
      "Video nào hiệu quả nhất và vì sao?",
      "Từ khóa nào trong tiêu đề đang tốt?",
      "Nên đăng vào thứ mấy?",
      "Độ dài video bao nhiêu thì tốt?",
      "Làm sao để phát triển kênh?",
      "kênh đang tăng trưởng hay đi xuống",
      "Which video performs best?",
      "when to post on Facebook",
    ]) expect(hasInsightIntent(q), q).toBe(true);
  });
  it("nhận câu về tiền quảng cáo, website và SEO", () => {
    for (const q of [
      "Chiến dịch nào đang lãng phí tiền?",
      "ROAS của tôi thế nào?",
      "Nên dồn ngân sách sang đâu?",
      "Nếu chi 30 triệu thì thu về bao nhiêu?",
      "Nguồn truy cập nào chuyển đổi tốt?",
      "Trang nào có tỷ lệ thoát cao?",
      "Từ khoá nào nên đẩy lên top?",
      "Which campaigns are wasted spend?",
      "How is my SEO ranking?",
    ]) expect(hasInsightIntent(q), q).toBe(true);
  });
  it("câu không liên quan không bật công cụ (tiết kiệm token)", () => {
    for (const q of ["chào bạn", "cảm ơn", "đổi màu cột sang xanh", "xin chào, bạn là ai"]) expect(hasInsightIntent(q), q).toBe(false);
  });
  it("câu xác nhận ngắn theo câu hỏi phân tích trước đó", () => {
    expect(wantsInsights(["nên làm video gì tiếp", "ok làm đi"])).toBe(true);
    expect(wantsInsights(["chào bạn", "ok"])).toBe(false);
    expect(wantsInsights([])).toBe(false);
  });
});
