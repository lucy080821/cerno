/**
 * Câu của người dùng có cần công cụ (vẽ biểu đồ / sửa dashboard) không?
 *
 * Định nghĩa công cụ và lời nhắc đi kèm tốn ~1.800 token mỗi yêu cầu, trong khi dịch vụ AI chỉ cho 8.000 token/phút. Câu hỏi
 * phân tích thuần tuý ("chỉ số này tốt chưa?", "video nào đang làm tốt?") không cần công cụ nên không gửi chúng: tiết kiệm
 * chỗ cho dữ liệu và tránh bị từ chối vì quá lớn. Nhận diện bằng từ khoá tiếng Việt/Anh; sai thì chỉ mất công cụ ở lượt đó
 * (người dùng nói rõ hơn là được), nên nghiêng về nhận diện rộng một chút.
 */

/** Động từ ra lệnh sửa/vẽ. Dùng ranh giới từ để "hiện tại", "tốt hơn"... không bị coi là lệnh. */
const VERBS = [
  "thêm", "tạo", "vẽ", "dựng", "show", "hiển thị", "đổi", "sửa", "chỉnh", "xoá", "xóa", "bỏ", "tắt", "bật", "lọc",
  "chỉ xem", "chuyển", "đặt", "cập nhật", "ẩn", "di chuyển", "căn", "phóng to", "thu nhỏ", "sắp xếp",
  "add", "remove", "delete", "change", "set", "draw", "plot", "create", "filter", "hide",
];

/** Tên loại chart: nhắc tới nghĩa là muốn xem/dựng chart dù không có động từ ("pie chart tỷ lệ view đi"). */
const CHART_WORDS = [
  "pie", "bar chart", "line chart", "area chart", "treemap", "funnel", "radar", "heatmap", "gauge", "scatter",
  "biểu đồ tròn", "biểu đồ cột", "biểu đồ đường", "biểu đồ vùng", "biểu đồ phễu", "biểu đồ nhiệt", "biểu đồ radar",
];

/** Câu xác nhận ngắn cho một đề xuất trước đó ("ok làm đi", "đồng ý"). */
const CONFIRM = /^(ok|oke|okay|được|đồng ý|ừ|ừm|vâng|có|yes|làm đi|thực hiện|tiến hành|go|làm luôn)(\b|\s|[.!]|$)/i;

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Ranh giới từ kiểu Unicode: lookbehind/lookahead thay cho \b (\b không hiểu chữ có dấu tiếng Việt).
const wordRe = (words: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "iu");
const VERB_RE = wordRe(VERBS);
const CHART_RE = wordRe(CHART_WORDS);

/** Cụm từ chứa âm tiết trùng với động từ lệnh nhưng nghĩa khác ("tóm tắt" ≠ "tắt", "nổi bật" ≠ "bật"). */
const NOT_COMMANDS = /(?<![\p{L}\p{N}])(?:tóm tắt|nổi bật|bật mí)(?![\p{L}\p{N}])/giu;

export function hasToolIntent(text: string): boolean {
  const t = text.replace(NOT_COMMANDS, " ").trim();
  return VERB_RE.test(t) || CHART_RE.test(t);
}

/**
 * `userMessages`: các câu của người dùng theo thứ tự, câu cuối là câu đang hỏi.
 * Câu xác nhận ngắn thì xét cả vài câu trước đó (người dùng đồng ý với việc AI vừa đề xuất).
 */
export function wantsTools(userMessages: string[]): boolean {
  const last = userMessages[userMessages.length - 1]?.trim() ?? "";
  if (!last) return false;
  if (hasToolIntent(last)) return true;
  if (last.length <= 40 && CONFIRM.test(last)) return userMessages.slice(-4, -1).some(hasToolIntent);
  return false;
}

/**
 * Từ khoá của câu hỏi cần TÍNH số liệu mới (so sánh, xếp hạng, tách theo nhóm, tổng/trung bình...). Ngữ cảnh gửi kèm chỉ
 * có số liệu của các widget đang có và vài dòng mẫu, nên câu loại này không trả lời được nếu AI không có công cụ tự tính
 * (show_chart, chỉ ĐỌC dữ liệu). Nghiêng về nhận diện rộng: sai thì chỉ tốn thêm token ở lượt đó.
 */
const DATA_WORDS = [
  "so sánh", "đối chiếu", "xếp hạng", "top", "nhiều nhất", "ít nhất", "cao nhất", "thấp nhất", "lớn nhất", "nhỏ nhất",
  "trung bình", "tổng", "tỷ lệ", "tỉ lệ", "phân bổ", "phân bố", "từng", "mỗi", "theo", "giữa", "bao nhiêu", "tính",
  "compare", "versus", "vs", "rank", "ranking", "most", "least", "highest", "lowest", "average", "total", "breakdown",
  "by", "per", "each", "how many", "how much", "calculate",
];
const DATA_RE = wordRe(DATA_WORDS);

export function hasDataIntent(text: string): boolean {
  return DATA_RE.test(text.replace(NOT_COMMANDS, " "));
}

/** Câu hỏi (hoặc câu xác nhận ngay sau đó) cần AI tự tính số liệu bằng công cụ đọc dữ liệu. */
export function wantsData(userMessages: string[]): boolean {
  const last = userMessages[userMessages.length - 1]?.trim() ?? "";
  if (!last) return false;
  if (hasDataIntent(last)) return true;
  if (last.length <= 40 && CONFIRM.test(last)) return userMessages.slice(-4, -1).some(hasDataIntent);
  return false;
}

/**
 * Từ khoá của câu hỏi cần BẢN PHÂN TÍCH KÊNH đã tính sẵn (xu hướng, nên làm nội dung gì, video/từ khoá nào hiệu quả, nên đăng khi nào,
 * so sánh nền tảng). Chỉ khi hợp, client mới xin server gửi hai công cụ channel_insights/video_performance (~700 token); không hợp thì
 * không tốn chỗ trong hạn mức token. Nghiêng về nhận diện hơi rộng, sai thì chỉ tốn thêm token ở lượt đó.
 */
const INSIGHT_WORDS = [
  "nên làm", "nên đăng", "nên thử", "nên tập trung", "nên cải thiện", "làm gì", "làm sao để", "phát triển kênh", "phát triển",
  "tăng trưởng", "xu hướng", "xu thế", "video nào", "bài nào", "nội dung nào", "chủ đề", "từ khoá", "từ khóa", "tiêu đề",
  "độ dài", "thứ mấy", "ngày nào", "khi nào đăng", "giờ nào", "nhịp đăng", "tần suất", "hiệu quả", "kém", "phân tích kênh",
  "gợi ý", "đề xuất", "nền tảng nào", "tương tác", "người đăng ký", "người theo dõi", "tiếp cận", "viral", "bứt phá",
  "roas", "cpa", "ctr", "ngân sách", "chiến dịch", "quảng cáo", "thất thoát", "lãng phí", "thu về", "chi bao nhiêu", "lượt truy cập", "nguồn truy cập",
  "tỷ lệ thoát", "trang nào", "seo", "lên top", "lượt nhấp", "dồn ngân sách", "đầu tư thêm",
  "budget", "campaign", "campaigns", "ad spend", "wasted", "traffic", "bounce", "ranking", "return on",
  "insight", "insights", "keyword", "keywords", "growth", "trend", "what should", "which video", "best time", "when to post", "how to grow", "improve", "title",
];
const INSIGHT_RE = wordRe(INSIGHT_WORDS);

export const hasInsightIntent = (text: string): boolean => INSIGHT_RE.test(text.replace(NOT_COMMANDS, " "));

export function wantsInsights(userMessages: string[]): boolean {
  const last = userMessages[userMessages.length - 1]?.trim() ?? "";
  if (!last) return false;
  if (hasInsightIntent(last)) return true;
  if (last.length <= 40 && CONFIRM.test(last)) return userMessages.slice(-4, -1).some(hasInsightIntent);
  return false;
}
