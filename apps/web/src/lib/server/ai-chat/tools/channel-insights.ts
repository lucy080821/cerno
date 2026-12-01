import { insightText, noteText, THEME_TITLE, TILE_LABEL, tileView } from "@/components/vertical/insight-text";
import type { Block, InsightReport } from "@/lib/verticals/insights";
import type { SourceInfo } from "../sources";
import { InsightsArgs } from "./args";
import { findSource } from "./lookup";
import type { ToolDeps, ToolResult } from "./types";
import { ToolError } from "./util";

/* ------------------------------ channel_insights ------------------------------ */

const MAX_INSIGHTS = 14;

/**
 * Nội dung trả cho AI: đúng các nhận định, thẻ số liệu và bảng mà trang Phân tích kênh đang hiện (cùng engine, cùng câu chữ), để AI
 * giải thích và đào sâu thay vì tự tính lại. Gọn (≤ 14 nhận định); số đã làm tròn sẵn trong câu chữ.
 */
export function insightsPayload(source: SourceInfo, report: InsightReport): Record<string, unknown> {
  const blocks = (b: Block): unknown => {
    if (b.type === "videos") return { name: b.key === "top" ? "video_noi_bat" : "video_thap_hon_muc_cu", videos: b.items.map((v) => ({ title: v.title, date: v.date, views: v.views, vs_normal: v.index, engagement_rate: v.er })) };
    if (b.type === "platforms") return { name: "tung_nen_tang", days: b.days, platforms: b.rows.slice(0, 8).map((p) => ({ platform: p.platform, reach: Math.round(p.reach), prev_reach: Math.round(p.prevReach), engagement: Math.round(p.engagement), prev_engagement: Math.round(p.prevEngagement), new_followers: Math.round(p.followers), posts: Math.round(p.posts) })) };
    return null;
  };
  return {
    source: source.alias,
    kind: report.profile === "youtube" ? "danh sách video YouTube" : "số liệu mạng xã hội theo ngày và nền tảng",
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
    reading_notes: "Các nhận định là TƯƠNG QUAN trong dữ liệu của người dùng, chưa chắc là nguyên nhân. So sánh dùng trung vị và chỉ video đã đăng từ 3 tuần trở lên. Không có nhận định nào về một chủ đề nghĩa là chưa đủ dữ liệu hoặc chưa thấy khác biệt, không phải là không có vấn đề.",
  };
}

export async function channelInsights(raw: unknown, sources: SourceInfo[], deps: ToolDeps): Promise<ToolResult> {
  const a = InsightsArgs.parse(raw);
  const source = findSource(sources, a.source);
  if (!deps.insights) throw new ToolError("Công cụ phân tích kênh chưa sẵn sàng.");
  const report = await deps.insights(source);
  if (!report) throw new ToolError(`Nguồn ${source.alias} không phải số liệu kênh mạng xã hội mà Cerno phân tích được (cần danh sách video có Tiêu đề, Ngày đăng, Lượt xem; hoặc số liệu theo ngày có Ngày, Nền tảng, Tiếp cận, Tương tác). Hãy dùng query_data cho nguồn này.`);
  return { ok: true, content: JSON.stringify(insightsPayload(source, report)), status: "Đang đọc phân tích kênh…" };
}
