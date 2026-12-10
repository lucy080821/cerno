import type { ToolDef } from "../../ai/types";
import { insightProfile } from "@/lib/verticals/insights";
import type { VerticalId } from "@/lib/verticals/registry";
import type { SourceInfo } from "../sources";
import { SHOW_CHART_DEF, SHOW_KPI_DEF } from "../visual";

/* ------------------------------ định nghĩa công cụ ------------------------------ */

const SOURCE_PARAM = { type: "string", description: "Tên ngắn của nguồn dữ liệu (s1, s2...) trong danh sách nguồn." };

const FILTER_SCHEMA = {
  type: "array",
  description: "Điều kiện lọc dòng (AND). Cột chữ: values. Cột số: min/max. Cột ngày: from/to dạng yyyy-mm-dd (gồm cả hai đầu).",
  items: {
    type: "object",
    properties: {
      column: { type: "string" },
      values: { type: "array", items: { type: "string" }, description: "Giữ các dòng có giá trị chính xác trong danh sách." },
      min: { type: "number" },
      max: { type: "number" },
      from: { type: "string" },
      to: { type: "string" },
    },
    required: ["column"],
  },
};

export const QUERY_DATA_DEF: ToolDef = {
  type: "function",
  function: {
    name: "query_data",
    description:
      "Tính số liệu gộp từ nguồn dữ liệu: nhóm theo 0-2 cột rồi tính tổng/trung bình/đếm... Trả về bảng kết quả, TỔNG CHUNG đã tính đúng (kể cả trung bình/đếm khác biệt) và số dòng khớp. " +
      "Cột ngày phải kèm grain (day/week/month/quarter/year/weekday...). Muốn tỷ số (ví dụ doanh thu trên mỗi đơn) dùng metric dạng formula, đừng tự chia.",
    parameters: {
      type: "object",
      properties: {
        source: SOURCE_PARAM,
        group_by: {
          type: "array",
          description: "Tối đa 2 cột nhóm. Bỏ trống = chỉ tính tổng chung.",
          items: { type: "object", properties: { column: { type: "string" }, grain: { type: "string", enum: ["day", "week", "month", "quarter", "year", "month_of_year", "weekday", "hour", "hour_of_day"] } }, required: ["column"] },
        },
        metrics: {
          type: "array",
          description: "1-5 số đo. Mỗi số đo là {column, agg} HOẶC {formula, name}. agg: sum, avg, count, min, max, count_distinct. formula ví dụ SUM([Doanh thu thực])/SUM([Số đơn]) (tên cột trong [ ]).",
          items: {
            type: "object",
            properties: {
              column: { type: "string" },
              agg: { type: "string", enum: ["sum", "avg", "count", "min", "max", "count_distinct"] },
              formula: { type: "string" },
              name: { type: "string", description: "Tên hiển thị (bắt buộc với formula)." },
            },
          },
        },
        filters: FILTER_SCHEMA,
        order_by: { type: "string", description: "Tên số đo (hoặc số thứ tự 1-5) để sắp xếp; mặc định theo số đo đầu tiên. Cột ngày thì sắp theo thời gian." },
        order: { type: "string", enum: ["desc", "asc"] },
        limit: { type: "integer", description: "Số dòng tối đa trả về (1-50, mặc định 20)." },
      },
      required: ["source", "metrics"],
    },
  },
};

export const COLUMN_INFO_DEF: ToolDef = {
  type: "function",
  function: {
    name: "column_info",
    description: "Xem một cột: các giá trị khác nhau (tối đa 200), khoảng giá trị số, hoặc ngày sớm nhất/muộn nhất. Dùng trước khi lọc để biết giá trị chính xác.",
    parameters: { type: "object", properties: { source: SOURCE_PARAM, column: { type: "string" } }, required: ["source", "column"] },
  },
};

export const SAMPLE_ROWS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "sample_rows",
    description: "Xem tối đa 10 dòng dữ liệu thô (sau khi lọc) để hiểu cấu trúc. Chỉ dùng khi cần, và chọn đúng các cột cần xem.",
    parameters: {
      type: "object",
      properties: { source: SOURCE_PARAM, columns: { type: "array", items: { type: "string" }, description: "Tối đa 10 cột." }, filters: FILTER_SCHEMA, limit: { type: "integer" } },
      required: ["source"],
    },
  },
};

export const PROFIT_REPORT_DEF: ToolDef = {
  type: "function",
  function: {
    name: "profit_report",
    description:
      "Báo cáo LÃI THẬT từ nguồn đơn hàng (đã trừ giá vốn, phí sàn, quảng cáo, ship shop chịu; cùng cách tính với trang Lãi lỗ). Trả tổng (đơn, doanh thu thực, các khoản chi phí, lãi, biên lãi, đơn lỗ, đơn hoàn/hủy) kèm số đơn CHƯA tính được lãi do thiếu giá vốn, và bảng chia theo nhóm. Chia được theo NGÀNH HÀNG (group_by=category): ngành do người bán chọn hoặc Cerno tự nhận diện từ tên sản phẩm, nên nguồn đơn hàng LUÔN có ngành dù không có cột \"ngành hàng\".",
    parameters: {
      type: "object",
      properties: {
        source: SOURCE_PARAM,
        from: { type: "string", description: "Ngày bắt đầu yyyy-mm-dd (gồm cả ngày này). Bỏ trống = từ đầu." },
        to: { type: "string", description: "Ngày kết thúc yyyy-mm-dd (gồm cả ngày này). Bỏ trống = đến cuối." },
        channel: { type: "string", description: "Chỉ tính một kênh (ví dụ Shopee, TikTok Shop). Bỏ trống = mọi kênh." },
        group_by: { type: "string", enum: ["none", "channel", "product", "category", "day", "month", "loss_reason"], description: "Cách chia bảng chi tiết (mặc định none = chỉ tổng). category = theo ngành hàng." },
        category_level: { type: "integer", description: "Khi group_by=category: cấp ngành (1 = ngành lớn nhất như Thời Trang Nữ, 2, 3 = chi tiết hơn). Mặc định 1." },
        category: { type: "string", description: "Chỉ xem các sản phẩm thuộc ngành này (khớp một phần tên ngành). Chỉ áp cho bảng chi tiết; phần tổng vẫn là toàn bộ đơn." },
        sort: { type: "string", enum: ["profit_desc", "profit_asc", "revenue_desc"], description: "Sắp xếp khi chia theo product, category hoặc channel. profit_asc = lỗ nhiều nhất trước." },
        limit: { type: "integer", description: "Số dòng tối đa của bảng chi tiết (1-30, mặc định 15)." },
      },
      required: ["source"],
    },
  },
};

export const CHANNEL_INSIGHTS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "channel_insights",
    description:
      "Đọc bản PHÂN TÍCH KÊNH mà Cerno đã tính sẵn cho một nguồn số liệu mạng xã hội (cùng nội dung trang Phân tích kênh): xu hướng, video/nội dung hiệu quả (độ dài, kiểu tiêu đề, chủ đề), ngày đăng tốt, nhịp đăng, tương tác, so sánh nền tảng, ngày tiếp cận tăng vọt, kèm số liệu và việc nên thử. " +
      "GỌI CÔNG CỤ NÀY TRƯỚC khi trả lời câu hỏi về xu hướng, nên làm nội dung gì, nên đăng khi nào, nền tảng nào tốt hơn, hoặc khi người dùng hỏi về một nhận định trên trang Phân tích kênh; rồi dùng query_data nếu cần đào sâu thêm. Chỉ dùng được cho nguồn là danh sách video YouTube hoặc số liệu theo ngày và nền tảng.",
    parameters: { type: "object", properties: { source: SOURCE_PARAM }, required: ["source"] },
  },
};

const AD_INSIGHTS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "channel_insights",
    description:
      "Đọc bản PHÂN TÍCH CHI TIÊU QUẢNG CÁO mà Cerno đã tính sẵn cho một nguồn báo cáo quảng cáo (cùng nội dung trang Phân tích chi tiêu): tiền đang thất thoát (chiến dịch không ra kết quả hoặc lỗ), nên dồn ngân sách từ đâu sang đâu và thu thêm khoảng bao nhiêu, so sánh nền tảng, xu hướng chi và hiệu quả, chiến dịch bị nhàm, ngày hiệu quả nhất, bảng từng chiến dịch. " +
      "GỌI CÔNG CỤ NÀY TRƯỚC khi trả lời câu hỏi về tiền quảng cáo đi đâu, chiến dịch nào nên giảm hoặc tăng, hoặc về một nhận định trên trang Phân tích chi tiêu. " +
      "Muốn ước tính 'chi X đồng trong N ngày thì thu về khoảng bao nhiêu' thì truyền budget (tổng tiền, đồng) và days: công cụ trả KHOẢNG thấp–cao theo mô hình khớp từ chính số liệu chi tiêu của người dùng, kèm mức tin cậy.",
    parameters: {
      type: "object",
      properties: {
        source: SOURCE_PARAM,
        budget: { type: "number", description: "Tuỳ chọn: tổng tiền định chi (đồng) để ước tính doanh thu hoặc chuyển đổi thu về." },
        days: { type: "integer", description: "Tuỳ chọn: số ngày chi khoản budget đó (1-365, mặc định 30)." },
      },
      required: ["source"],
    },
  },
};

const DIGITAL_INSIGHTS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "channel_insights",
    description:
      "Đọc bản PHÂN TÍCH WEBSITE VÀ SEO mà Cerno đã tính sẵn cho một nguồn báo cáo Google Analytics 4 hoặc Search Console (cùng nội dung trang Phân tích website và SEO): nguồn truy cập đáng đầu tư hoặc đang kém, trang đang để mất khách, truy cập tăng mà chuyển đổi không tăng, từ khoá gần top có thể thêm bao nhiêu lượt nhấp, từ khoá đã ở trang 1 mà ít người bấm, từ khoá đang mất lượt nhấp, kèm bảng nguồn, trang, từ khoá. " +
      "GỌI CÔNG CỤ NÀY TRƯỚC khi trả lời câu hỏi về lượt truy cập, chuyển đổi, nguồn nào tốt, trang nào cần sửa, từ khoá nào nên đẩy, hoặc về một nhận định trên trang Phân tích website và SEO.",
    parameters: { type: "object", properties: { source: SOURCE_PARAM }, required: ["source"] },
  },
};

export const MEDIA_LIBRARY_DEF: ToolDef = {
  type: "function",
  function: {
    name: "media_library",
    description:
      "Đọc THƯ VIỆN VIDEO và các BÀI ĐĂNG của người dùng (tính năng Đăng bài lên Facebook, YouTube, TikTok, Instagram, LinkedIn; video ngắn lẫn video dài): có bao nhiêu video, video nào chưa đăng, bài nào đã hẹn giờ và lúc nào, bài nào đã đăng, bài nào lỗi và vì sao, lượt xem/thích/bình luận từng bài. " +
      "view=summary (mặc định) = tổng quan: số video, số bài theo trạng thái và nền tảng, lịch sắp đăng, bài đăng gần đây, bài lỗi, video chưa đăng. view=videos = danh sách video (lọc theo từ khoá, not_posted, ngày tải lên). view=posts = danh sách bài (lọc theo platform, status, ngày, từ khoá; sắp xếp theo mới nhất, views_desc, engagement_desc). " +
      "GỌI CÔNG CỤ NÀY TRƯỚC khi trả lời mọi câu hỏi về video, lịch đăng, trạng thái hoặc kết quả bài đăng.",
    parameters: {
      type: "object",
      properties: {
        view: { type: "string", enum: ["summary", "videos", "posts"] },
        platform: { type: "string", enum: ["facebook", "youtube", "tiktok"] },
        status: { type: "string", enum: ["draft", "scheduled", "publishing", "processing", "published", "failed", "canceled"] },
        from: { type: "string", description: "Từ ngày yyyy-mm-dd (giờ Việt Nam). view=posts lọc theo ngày hẹn hoặc ngày đăng; view=videos theo ngày tải lên." },
        to: { type: "string", description: "Đến ngày yyyy-mm-dd (gồm cả ngày này)." },
        keyword: { type: "string", description: "Chỉ mục có từ/cụm này trong tên video, ghi chú, thẻ, tiêu đề hoặc caption." },
        not_posted: { type: "boolean", description: "view=videos: chỉ video chưa có bài nào đã đăng hoặc hẹn giờ." },
        sort: { type: "string", enum: ["recent", "oldest", "views_desc", "engagement_desc"] },
        limit: { type: "integer", description: "Số dòng tối đa (1-30, mặc định 15)." },
      },
    },
  },
};

export const channelInsightsDef = (vertical: VerticalId | null | undefined): ToolDef => (vertical === "ad" ? AD_INSIGHTS_DEF : vertical === "digital" ? DIGITAL_INSIGHTS_DEF : CHANNEL_INSIGHTS_DEF);

export const VIDEO_PERFORMANCE_DEF: ToolDef = {
  type: "function",
  function: {
    name: "video_performance",
    description:
      "Phân tích SÂU danh sách video YouTube (chỉ nguồn là bảng video). Đã chuẩn hoá theo tuổi video, so trung vị, kèm số video của từng nhóm. 4 chế độ (view): " +
      "videos = bảng từng video với vs_normal (lượt xem so với mức bình thường của kênh), thứ hạng, tỷ lệ tương tác, người đăng ký mỗi 1.000 lượt xem, độ dài, thứ đăng; sắp xếp/lọc theo từ khoá. " +
      "keywords = từ khoá/cụm từ trong tiêu đề hiệu quả nhất và kém nhất (lift = trung vị lượt xem khi có cụm so với khi không). " +
      "factors = so sánh theo độ dài video, thứ đăng, kiểu tiêu đề (có số, câu hỏi, ngoặc, IN HOA, dài). " +
      "video = một video cụ thể (tham số title): vị trí so với cả kênh, từ khoá của nó và các video giống nhất. " +
      "Dùng khi người dùng hỏi video nào hiệu quả/kém và vì sao, từ khoá nào nên dùng, nên làm video dài bao nhiêu, đăng thứ mấy, hoặc nên làm gì để phát triển kênh. Kết hợp với channel_insights và query_data.",
    parameters: {
      type: "object",
      properties: {
        source: SOURCE_PARAM,
        view: { type: "string", enum: ["videos", "keywords", "factors", "video"] },
        sort: { type: "string", enum: ["views_desc", "views_asc", "vs_normal_desc", "vs_normal_asc", "engagement_desc", "subs_desc", "recent"], description: "Chỉ cho view=videos (mặc định vs_normal_desc = hiệu quả nhất so với bình thường). vs_normal_asc = kém nhất." },
        limit: { type: "integer", description: "Số dòng tối đa (1-20, mặc định 10; keywords tối đa 12 mỗi nhóm, mặc định 8)." },
        keyword: { type: "string", description: "view=videos: chỉ video có từ/cụm này trong tiêu đề." },
        title: { type: "string", description: "view=video: tên hoặc một phần tên video." },
        include_young: { type: "boolean", description: "view=videos: gồm cả video đăng chưa đủ 21 ngày (mặc định không, vì lượt xem chưa chín)." },
        min_videos: { type: "integer", description: "view=keywords: số video tối thiểu của một cụm (3-10, mặc định 4)." },
      },
      required: ["source", "view"],
    },
  },
};

/** `visual`: chỉ true ở lượt người dùng đang yêu cầu hình (xem `wantsVisual`), để các lượt khác không tốn thêm token cho hai công cụ vẽ. */
export function toolDefs(sources: SourceInfo[], opts: { visual?: boolean; insights?: boolean | VerticalId; videos?: boolean; media?: boolean } = {}): ToolDef[] {
  // Thư viện video không cần nguồn số liệu nào: ở subdomain Đăng bài chỉ có công cụ media_library.
  if (opts.media && !sources.length) return [MEDIA_LIBRARY_DEF];
  if (!sources.length) return [];
  const defs = [QUERY_DATA_DEF, COLUMN_INFO_DEF, SAMPLE_ROWS_DEF];
  if (opts.media) defs.push(MEDIA_LIBRARY_DEF);
  if (sources.some((s) => s.kind === "orders")) defs.push(PROFIT_REPORT_DEF);
  // Chỉ subdomain có phân tích (social, ad, digital; `true` = social), và chỉ khi có nguồn mà engine nhận ra (nếu không thì công cụ chỉ tốn token).
  const iv: VerticalId | null = opts.insights === true ? "social" : opts.insights ? opts.insights : null;
  if (iv && sources.some((s) => s.kind === "sheet" && insightProfile(iv, s.columns as never))) defs.push(channelInsightsDef(iv));
  if (opts.videos && sources.some((s) => s.kind === "sheet" && insightProfile("social", s.columns as never)?.id === "youtube")) defs.push(VIDEO_PERFORMANCE_DEF);
  if (opts.visual) defs.push(SHOW_CHART_DEF, SHOW_KPI_DEF);
  return defs;
}
