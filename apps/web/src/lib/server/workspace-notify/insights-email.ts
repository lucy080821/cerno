import { insightText } from "@/components/vertical/insight-text";
import { headlines, type Insight, type InsightReport } from "@/lib/verticals/insights";
import { toEn } from "@/lib/server/mail/bilingual";
import type { EmailInsight, EmailInsightText } from "@/lib/server/mail/report-email";

/**
 * Nhận định về kênh trong email báo cáo định kỳ của subdomain mạng xã hội: lấy đúng các "điểm chính" của trang Phân tích kênh
 * (cùng engine, cùng câu chữ `insightText`) nên email, trang và Hỏi AI không lệch nhau. Hàm thuần, không dùng AI.
 */

/** Số nhận định tối đa trong một email (đủ để đọc nhanh, phần còn lại nằm ở trang Phân tích kênh). */
export const MAX_EMAIL_INSIGHTS = 3;

/** Chỉ báo cáo hằng tuần và hằng tháng: nhận định đổi chậm, gửi hằng ngày chỉ lặp lại một nội dung. */
export const insightsFrequencies = new Set(["weekly", "monthly"]);

/**
 * Số và đơn vị trong câu chữ được định dạng kiểu Việt ("1,5", "1.234", "8,3 nghìn"). Ở phần tiếng Anh của thư đổi sang kiểu Anh
 * ("1.5", "1,234", "8.3K"). Chỉ đổi ngoài dấu ngoặc kép, vì tên video/chủ đề (trong ngoặc kép) là dữ liệu người dùng, không được sửa.
 */
export function enNumbers(s: string): string {
  return s
    .split(/("[^"]*")/)
    .map((part, i) => (i % 2 ? part : convertOutsideQuotes(part)))
    .join("");
}

function convertOutsideQuotes(s: string): string {
  return s
    // 8,3 nghìn → 8.3K ; 1,2 triệu → 1.2M ; 3 tỷ → 3B
    .replace(/(\d+)(?:,(\d+))? (nghìn|triệu|tỷ)/g, (_, a: string, b: string | undefined, u: string) => `${a}${b ? `.${b}` : ""}${u === "nghìn" ? "K" : u === "triệu" ? "M" : "B"}`)
    // 1.234.567 → 1,234,567 (dấu chấm ngăn nghìn) và phần thập phân dùng dấu phẩy → dấu chấm
    .replace(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+/g, (m) => {
      const [int, dec] = m.split(",");
      return `${int!.replace(/\./g, ",")}${dec ? `.${dec}` : ""}`;
    });
}

const textOf = (i: Insight): { vi: EmailInsightText; en: EmailInsightText } => {
  const x = insightText(i);
  const vi = { title: x.title, detail: x.detail.join(" "), tryIt: x.tryIt };
  return {
    vi,
    en: { title: enNumbers(toEn(x.title)), detail: x.detail.map((d) => enNumbers(toEn(d))).join(" "), tryIt: enNumbers(toEn(x.tryIt)) },
  };
};

/** Các điểm chính (tối đa `max`) từ các báo cáo phân tích của những nguồn dùng trong báo cáo, theo mức quan trọng. */
export function buildEmailInsights(reports: InsightReport[], max = MAX_EMAIL_INSIGHTS): EmailInsight[] {
  const all = reports.flatMap((r) => r.insights);
  return headlines(all, max).map((i) => ({ tone: i.tone, ...textOf(i) }));
}
