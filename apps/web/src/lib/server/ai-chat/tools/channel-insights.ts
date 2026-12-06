import { insightText, noteText, THEME_TITLE, TILE_LABEL, tileView, VERDICT_LABEL, verdictLine } from "@/components/vertical/insight-text";
import { breakEvenRoas, DEFAULT_AD_BENCH, goodRoas, judge, planScale, projectBudget, type Block, type InsightReport } from "@/lib/verticals/insights";
import type { VerticalId } from "@/lib/verticals/registry";
import type { SourceInfo } from "../sources";
import { InsightsArgs } from "./args";
import { findSource } from "./lookup";
import type { ToolDeps, ToolResult } from "./types";
import { ToolError } from "./util";

/* ------------------------------ channel_insights ------------------------------ */

const MAX_INSIGHTS = 14;
/** Trần độ dài của kết quả (công cụ cắt ở 9.000 ký tự). */
const PAYLOAD_CHARS = 8800;
const r0 = (x: number | null | undefined): number | null => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x));
const r2 = (x: number | null | undefined): number | null => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const r4 = (x: number | null | undefined): number | null => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000);

const KIND: Record<InsightReport["profile"], string> = {
  youtube: "danh sách video YouTube",
  social: "số liệu mạng xã hội theo ngày và nền tảng",
  ad: "báo cáo quảng cáo theo ngày và chiến dịch",
  web: "báo cáo website (Google Analytics 4) theo ngày",
  seo: "báo cáo Search Console theo ngày và từ khoá",
};

const READING: Record<InsightReport["profile"], string> = {
  youtube: "Các nhận định là TƯƠNG QUAN trong dữ liệu của người dùng, chưa chắc là nguyên nhân. So sánh dùng trung vị và chỉ video đã đăng từ 3 tuần trở lên. Không có nhận định nào về một chủ đề nghĩa là chưa đủ dữ liệu hoặc chưa thấy khác biệt, không phải là không có vấn đề.",
  social: "Các nhận định là TƯƠNG QUAN trong dữ liệu của người dùng, chưa chắc là nguyên nhân. So sánh kỳ gần nhất với kỳ liền trước cùng độ dài. Không có nhận định nào về một chủ đề nghĩa là chưa đủ dữ liệu hoặc chưa thấy khác biệt, không phải là không có vấn đề.",
  ad: "Số tiền 'có thể thêm' là ƯỚC TÍNH kèm giả định (hiệu quả thường giảm khi tăng ngân sách), không phải cam kết: nói là 'khoảng', nêu giả định, đề xuất thử từng bước nhỏ 10 đến 20% rồi đo lại. Kỳ so sánh là kỳ gần nhất với kỳ liền trước cùng độ dài. Không có nhận định nào nghĩa là chưa đủ dữ liệu hoặc chưa thấy khác biệt, không phải là không có vấn đề. Doanh thu từ quảng cáo chưa trừ giá vốn và phí. Kết luận 'hiệu quả / không hiệu quả' (danh_gia_hieu_qua và verdict từng chiến dịch) dựa trên mức chuẩn mặc định (biên lãi gộp 30% => ROAS hòa vốn 3,33; tỷ lệ nhấp 1%; tỷ lệ chuyển đổi 2%), chưa chắc đúng với shop này: luôn nêu mức chuẩn đã dùng và hỏi biên lãi thật nếu người dùng cần kết luận chắc hơn. Câu hỏi \"dồn tiền vào một sản phẩm hay rải đều\": dùng bảng don_hay_rai_ngan_sach (sản phẩm thắng/thua/đang thử, số tiền thử một sản phẩm, mức dừng khi chưa ra đơn, số sản phẩm nên thử cùng lúc với ngân sách hiện tại); giải thích vì sao rải mỏng làm không sản phẩm nào đủ đơn để kết luận.",
  web: "Các nhận định là TƯƠNG QUAN trong dữ liệu của người dùng, chưa chắc là nguyên nhân. Số 'có thể thêm' là ước tính (đã chiết khấu hiệu quả khi mở rộng). Kỳ so sánh là kỳ gần nhất với kỳ liền trước cùng độ dài. Không có nhận định nào nghĩa là chưa đủ dữ liệu, không phải là không có vấn đề.",
  seo: "Số lượt nhấp 'có thể thêm' là ƯỚC TÍNH theo tỷ lệ nhấp phổ biến ở từng vị trí tìm kiếm; kết quả thật phụ thuộc đối thủ và loại từ khoá, nói là 'khoảng' và đề xuất thử rồi đo lại. Kỳ so sánh là kỳ gần nhất với kỳ liền trước cùng độ dài. Không có nhận định nào nghĩa là chưa đủ dữ liệu, không phải là không có vấn đề.",
};

const WRONG_SOURCE: Record<VerticalId, string> = {
  social: "không phải số liệu kênh mạng xã hội mà Cerno phân tích được (cần danh sách video có Tiêu đề, Ngày đăng, Lượt xem; hoặc số liệu theo ngày có Ngày, Nền tảng, Tiếp cận, Tương tác)",
  ad: "không phải báo cáo quảng cáo mà Cerno phân tích được (cần các cột Ngày, Chiến dịch, Chi phí; thêm Doanh thu và Chuyển đổi để có đủ nhận định)",
  digital: "không phải báo cáo Google Analytics 4 hoặc Search Console mà Cerno phân tích được (GA4 cần Ngày, Lượt truy cập; Search Console cần Ngày, Lượt nhấp, Lượt hiển thị)",
  ecom: "không có phân tích riêng",
};

/**
 * Nội dung trả cho AI: đúng các nhận định, thẻ số liệu và bảng mà trang Phân tích đang hiện (cùng engine, cùng câu chữ), để AI giải thích
 * và đào sâu thay vì tự tính lại. Gọn (≤ 14 nhận định); số đã làm tròn sẵn trong câu chữ. Quảng cáo có thêm ước tính theo ngân sách khi người
 * dùng hỏi "chi X thì thu về bao nhiêu" (`budget` + `days`).
 */
export function insightsPayload(source: SourceInfo, report: InsightReport, opts: { budget?: number; days?: number } = {}): Record<string, unknown> {
  const blocks = (b: Block): unknown => {
    if (b.type === "videos") return { name: b.key === "top" ? "video_noi_bat" : "video_thap_hon_muc_cu", videos: b.items.map((v) => ({ title: v.title, date: v.date, views: v.views, vs_normal: v.index, engagement_rate: v.er })) };
    if (b.type === "platforms") return { name: "tung_nen_tang", days: b.days, platforms: b.rows.slice(0, 8).map((p) => ({ platform: p.platform, reach: Math.round(p.reach), prev_reach: Math.round(p.prevReach), engagement: Math.round(p.engagement), prev_engagement: Math.round(p.prevEngagement), new_followers: Math.round(p.followers), posts: Math.round(p.posts) })) };
    if (b.type === "campaigns") return { name: "tung_chien_dich", days: b.days, campaigns: b.rows.slice(0, 10).map((c) => ({ campaign: c.name, platform: c.platform, spend: r0(c.spend), prev_spend: r0(c.prevSpend), revenue: r0(c.revenue), conversions: r0(c.conversions), roas: r2(c.roas), cost_per_conversion: r0(c.cpa), ctr: r4(c.ctr), conversion_rate: r4(c.cvr), ...(b.minSpend !== undefined ? { verdict: VERDICT_LABEL[judge({ spend: c.spend, revenue: c.revenue, conversions: c.conversions, cvr: c.cvr, minSpend: b.minSpend }, DEFAULT_AD_BENCH).verdict] } : {}) })) };
    if (b.type === "ad_verdict") {
      const bench = DEFAULT_AD_BENCH;
      const one = (t: { name: string; spend: number; revenue: number | null; conversions: number | null; cvr: number | null }, minSpend: number) => {
        const j = judge({ spend: t.spend, revenue: t.revenue, conversions: t.conversions, cvr: t.cvr, minSpend }, bench);
        return { verdict: VERDICT_LABEL[j.verdict], why: verdictLine(t, j.reason, bench) };
      };
      return {
        name: "danh_gia_hieu_qua",
        days: b.days,
        benchmarks_used: { gross_margin: bench.margin, break_even_roas: r2(breakEvenRoas(bench)), good_roas_from: r2(goodRoas(bench)), ctr: bench.ctr, conversion_rate: bench.cvr, note: "mức chuẩn mặc định phổ biến, người dùng đổi được ở trang; nói rõ mức chuẩn khi kết luận" },
        overall: { ...one(b.total, 0), conversion_rate: r4(b.total.cvr), ctr: r4(b.total.ctr) },
        platforms: b.platforms.map((p) => ({ platform: p.name, spend: r0(p.spend), ...one(p, b.minSpend) })),
      };
    }
    if (b.type === "ad_scale") {
      const p = planScale(b.rows, DEFAULT_AD_BENCH, { days: b.days });
      if (!p.mode) return null;
      const STATUS = { winner: "thắng (nên dồn tiền)", loser: "thua (nên dừng)", testing: "đang thử (chưa đủ đơn)", breakeven: "sát hòa vốn" } as const;
      const a = p.advice;
      const daily = new Map(a.allocation.map((x) => [`${x.platform}\u0000${x.name}`, x.daily]));
      return {
        name: "don_hay_rai_ngan_sach",
        headline: { focus: "dồn tiền vào sản phẩm thắng", too_thin: "đang rải tiền quá mỏng", test_focused: "chưa có sản phẩm thắng, thử tập trung", no_data: "chưa đủ dữ liệu" }[a.headline],
        break_even_cost_per_order: r0(a.breakEvenCpa),
        test_cost_per_product: r0(a.testCost),
        stop_if_spent_without_order: a.breakEvenCpa !== null ? r0(a.breakEvenCpa * Math.log(10)) : null,
        daily_budget: r0(a.dailyBudget),
        max_tests_at_once: a.maxTests,
        underfunded_tests: a.underfunded,
        // Số liệu chi/đơn/ROAS của từng chiến dịch nằm ở bảng tung_chien_dich; ở đây chỉ kết luận và gợi ý.
        campaigns: p.items.slice(0, 10).map((i) => ({ campaign: i.name, status: STATUS[i.status], spend_more_to_decide: r0(i.needMore), suggested_daily: r0(daily.get(`${i.platform}\u0000${i.name}`) ?? 0) })),
      };
    }
    if (b.type === "sources") return { name: "tung_nguon_truy_cap", days: b.days, sources: b.rows.slice(0, 8).map((x) => ({ source: x.name, sessions: r0(x.sessions), prev_sessions: r0(x.prevSessions), conversions: r0(x.conversions), conversion_rate: r4(x.cr), revenue: r0(x.revenue) })) };
    if (b.type === "pages") return { name: "cac_trang_nhieu_truy_cap", days: b.days, pages: b.rows.slice(0, 8).map((x) => ({ page: x.name, sessions: r0(x.sessions), bounce_rate: r2(x.bounce), conversion_rate: r4(x.cr) })) };
    if (b.type === "queries") return { name: "tu_khoa_tim_kiem", days: b.days, queries: b.rows.slice(0, 12).map((x) => ({ query: x.name, clicks: r0(x.clicks), prev_clicks: r0(x.prevClicks), impressions: r0(x.impressions), ctr: r4(x.ctr), position: r2(x.position), extra_clicks_per_month_if_improved: x.gain })) };
    if (b.type === "budget") {
      return {
        name: "mo_hinh_uoc_luong_ngan_sach",
        value_is: b.metric === "revenue" ? "doanh thu từ quảng cáo" : "số chuyển đổi",
        scopes: b.models.map((m) => ({ scope: m.scope === "all" ? "toàn bộ quảng cáo" : m.label, days_used: m.days, avg_daily_spend: m.spend0, elasticity_b: m.b, elasticity_measured_from_data: m.fitted })),
      };
    }
    return null;
  };
  const out: Record<string, unknown> = {
    source: source.alias,
    kind: KIND[report.profile],
    data_up_to: report.asOf,
    notes: report.notes.map(noteText),
    metrics: report.tiles.map((t) => {
      const v = tileView(t);
      return { name: TILE_LABEL[t.key], value: v.value, compare: v.parts.join(" · ") };
    }),
    findings: report.insights.slice(0, MAX_INSIGHTS).map((i) => {
      const x = insightText(i);
      return { theme: THEME_TITLE[i.theme], tone: i.tone === "good" ? "tích cực" : i.tone === "warn" ? "cần chú ý" : "ghi nhận", title: x.title, detail: x.detail.join(" "), suggested_test: x.tryIt };
    }),
    tables: report.blocks.map(blocks).filter(Boolean),
    reading_notes: READING[report.profile],
  };
  if (opts.budget) {
    const days = opts.days ?? 30;
    const b = report.blocks.find((x): x is Extract<Block, { type: "budget" }> => x.type === "budget");
    if (!b) out.budget_estimate = { error: "Chưa ước tính được: cần báo cáo có ít nhất 14 ngày có chi tiêu và có cột Doanh thu từ quảng cáo hoặc Lượt chuyển đổi." };
    else {
      out.budget_estimate = {
        budget: Math.round(opts.budget),
        days,
        value_is: b.metric === "revenue" ? "doanh thu từ quảng cáo (chưa trừ giá vốn và phí)" : "số chuyển đổi",
        scopes: b.models.slice(0, 6).map((m) => {
          const e = projectBudget(m, opts.budget!, days);
          if (!e) return { scope: m.scope === "all" ? "toàn bộ quảng cáo" : m.label, error: "không tính được" };
          return {
            scope: m.scope === "all" ? "toàn bộ quảng cáo" : m.label,
            expected: Math.round(e.expected),
            low: Math.round(e.low),
            high: Math.round(e.high),
            return_per_dong: r2(e.perUnit),
            confidence: e.confidence === "high" ? "khá chắc" : e.confidence === "medium" ? "tương đối" : "kém chắc chắn",
            above_ever_spent_per_day: e.beyondRange,
            ratio_to_usual_daily_spend: r2(e.ratioToUsual),
          };
        }),
        caveat: "Ước tính từ ngày chi tiêu gần đây của chính người dùng, giả định hiệu quả mỗi đồng giảm dần khi tăng ngân sách. Luôn nêu KHOẢNG và mức tin cậy, không nói là cam kết.",
      };
    }
  }
  // Giữ cả kết quả dưới giới hạn của công cụ (9.000 ký tự, quá thì bị cắt giữa chừng và JSON hỏng): bớt dần bảng "dồn hay rải".
  const scale = (out.tables as Record<string, unknown>[]).find((t) => t.name === "don_hay_rai_ngan_sach") as { campaigns?: unknown[] } | undefined;
  for (const n of [6, 3, 0]) {
    if (!scale?.campaigns || JSON.stringify(out).length <= PAYLOAD_CHARS) break;
    scale.campaigns = scale.campaigns.slice(0, n);
  }
  return out;
}

export async function channelInsights(raw: unknown, sources: SourceInfo[], deps: ToolDeps): Promise<ToolResult> {
  const a = InsightsArgs.parse(raw);
  const source = findSource(sources, a.source);
  if (!deps.insights) throw new ToolError("Công cụ phân tích chưa sẵn sàng.");
  const vertical: VerticalId = deps.vertical ?? "social";
  const report = await deps.insights(source, vertical);
  if (!report) throw new ToolError(`Nguồn ${source.alias} ${WRONG_SOURCE[vertical]}. Hãy dùng query_data cho nguồn này.`);
  const status = vertical === "ad" ? "Đang đọc phân tích chi tiêu quảng cáo…" : vertical === "digital" ? "Đang đọc phân tích website và SEO…" : "Đang đọc phân tích kênh…";
  return { ok: true, content: JSON.stringify(insightsPayload(source, report, { budget: a.budget, days: a.days })), status };
}
