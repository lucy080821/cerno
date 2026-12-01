import { insightProfile } from "@/lib/verticals/insights";
import type { ToolDef } from "../../ai/types";
import type { SourceInfo } from "../sources";
import { runTool } from "./index";
import type { ToolDeps } from "./types";

/**
 * Hai công cụ phân tích kênh (channel_insights, video_performance) cho KHUNG CHAT TRONG EDITOR. Khác trang Hỏi AI: vòng gọi công cụ
 * chạy ở TRÌNH DUYỆT (server /api/chat chỉ chuyển một lượt), nên công cụ được thực thi qua POST /api/ai/insight-tool, và vì ngân sách
 * token của khung chat này rất chặt (Groq miễn phí 8.000 token/phút) nên định nghĩa không có tham số `source` (nguồn do server tự chọn)
 * và kết quả được RÚT GỌN (`compactResult`, ≤ EDITOR_RESULT_CHARS ký tự). Số liệu vẫn lấy từ chính `runTool` nên y hệt trang Hỏi AI.
 */

export const EDITOR_INSIGHT_TOOLS = new Set(["channel_insights", "video_performance"]);
/** Kết quả gửi lại cho model tối đa ngần này ký tự (~1.100 token). */
export const EDITOR_RESULT_CHARS = 2600;
export const MAX_INSIGHT_SOURCES = 4;

export interface Recognised {
  /** Nguồn dùng cho channel_insights (danh sách video hoặc số liệu theo ngày). */
  insights: SourceInfo | null;
  /** Nguồn là danh sách video YouTube, dùng cho video_performance. */
  video: SourceInfo | null;
}

/** Nguồn đầu tiên mà engine phân tích nhận ra (theo thứ tự dashboard liệt kê), tách riêng cho nguồn video. Nguồn đơn hàng không tham gia. */
export function recognise(sources: SourceInfo[]): Recognised {
  let insights: SourceInfo | null = null;
  let video: SourceInfo | null = null;
  for (const s of sources) {
    if (s.kind !== "sheet") continue;
    const p = insightProfile("social", s.columns as never);
    if (!p) continue;
    insights ??= s;
    if (p.id === "youtube") video ??= s;
  }
  return { insights, video };
}

export const EDITOR_INSIGHT_PROMPT = `

Phân tích kênh: nguồn dữ liệu của dashboard là số liệu kênh mạng xã hội, Cerno đã tính sẵn bản phân tích. Với câu hỏi về xu hướng, nên làm nội dung gì, nên đăng khi nào, video/từ khoá nào hiệu quả, so sánh nền tảng, hãy GỌI công cụ trước rồi dùng NGUYÊN số liệu trong kết quả (đừng tự tính lại):
- channel_insights: các nhận định chính, chỉ số, việc nên thử.
- video_performance (nếu có): view=videos (từng video, vs_normal = lượt xem so với mức bình thường của kênh), keywords (từ khoá trong tiêu đề, lift = trung vị khi có / khi không), factors (độ dài, thứ đăng, kiểu tiêu đề), video (một video, tham số title).
Quy tắc: nhận định là TƯƠNG QUAN, không phải nguyên nhân (nói "có vẻ", "đi cùng với", nêu số video của nhóm); nhóm dưới 3 video (reliable=false) chỉ là gợi ý; video đăng chưa đủ 21 ngày không đem so; không có nhận định nào về một chủ đề nghĩa là chưa đủ dữ liệu, đừng kết luận kênh không có vấn đề; đề xuất cuối là việc THỬ cụ thể kèm cách đo, không hứa chắc kết quả.`;

const VIDEO_DEF: ToolDef = {
  type: "function",
  function: {
    name: "video_performance",
    description: "Phân tích sâu video YouTube của dashboard: view=videos (bảng từng video, sort/keyword), keywords (từ khoá tiêu đề hiệu quả/kém), factors (độ dài, thứ đăng, kiểu tiêu đề), video (một video, cần title).",
    parameters: {
      type: "object",
      properties: {
        view: { type: "string", enum: ["videos", "keywords", "factors", "video"] },
        sort: { type: "string", enum: ["views_desc", "views_asc", "vs_normal_desc", "vs_normal_asc", "engagement_desc", "subs_desc", "recent"], description: "view=videos; mặc định vs_normal_desc, vs_normal_asc = kém nhất." },
        limit: { type: "integer", description: "Số dòng (tối đa 6)." },
        keyword: { type: "string", description: "view=videos: lọc theo từ trong tiêu đề." },
        title: { type: "string", description: "view=video: tên hoặc một phần tên video." },
      },
      required: ["view"],
    },
  },
};

const INSIGHTS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "channel_insights",
    description: "Bản phân tích kênh đã tính sẵn của dashboard: nhận định chính (xu hướng, nội dung hiệu quả, thời điểm đăng, so sánh nền tảng), chỉ số và việc nên thử.",
    parameters: { type: "object", properties: {} },
  },
};

/** Công cụ gửi cho model: channel_insights khi có nguồn nhận ra; thêm video_performance khi có nguồn video. */
export function editorInsightDefs(rec: Recognised): ToolDef[] {
  const defs: ToolDef[] = [];
  if (rec.insights) defs.push(INSIGHTS_DEF);
  if (rec.video) defs.push(VIDEO_DEF);
  return defs;
}

const trim = (s: unknown, n: number): string => (typeof s === "string" && s.length > n ? `${s.slice(0, n - 1)}…` : String(s ?? ""));

/** Rút gọn kết quả của `runTool` cho khung chat editor (bỏ bảng, ví dụ, giải thích dài; cắt số dòng). */
export function compactResult(name: string, content: string): string {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(content) as Record<string, unknown>;
  } catch {
    return content.slice(0, EDITOR_RESULT_CHARS);
  }
  delete j.source;
  if (name === "channel_insights") {
    delete j.tables;
    delete j.kind;
    if (Array.isArray(j.metrics)) j.metrics = j.metrics.slice(0, 6);
    if (Array.isArray(j.findings)) j.findings = j.findings.slice(0, 5).map((f: Record<string, unknown>) => ({ ...f, detail: trim(f.detail, 230) }));
    j.reading_notes = "Tương quan, không phải nguyên nhân. Thiếu nhận định = chưa đủ dữ liệu.";
  } else {
    j.caveat = "Chỉ video đã đăng ≥ 21 ngày, so trung vị; nhóm < 3 video chỉ là gợi ý; tương quan, không phải nguyên nhân.";
    for (const k of ["best_keywords", "worst_keywords"]) {
      if (Array.isArray(j[k])) j[k] = (j[k] as Record<string, unknown>[]).map(({ examples: _e, ...r }) => r);
    }
    if (Array.isArray(j.most_similar_videos)) j.most_similar_videos = (j.most_similar_videos as unknown[]).slice(0, 2);
  }
  const s = JSON.stringify(j);
  return s.length > EDITOR_RESULT_CHARS ? `${s.slice(0, EDITOR_RESULT_CHARS)}…(đã cắt bớt)` : s;
}

/** Chạy một công cụ của khung chat editor. Không ném lỗi: lỗi trả "LỖI: ..." để model sửa tham số. */
export async function runEditorInsightTool(name: string, rawArgs: unknown, sources: SourceInfo[], deps: ToolDeps): Promise<{ ok: boolean; content: string }> {
  if (!EDITOR_INSIGHT_TOOLS.has(name)) return { ok: false, content: `LỖI: Không có công cụ "${name}".` };
  const rec = recognise(sources);
  const hit = name === "video_performance" ? rec.video : rec.insights;
  if (!hit) return { ok: false, content: "LỖI: Nguồn dữ liệu của dashboard này không phải số liệu kênh mà Cerno phân tích được." };
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
  const limit = typeof args.limit === "number" ? Math.min(6, Math.max(1, Math.floor(args.limit))) : 5;
  const keywordCap = args.view === "keywords" ? Math.min(limit, 4) : limit;
  const res = await runTool(name, JSON.stringify({ ...args, source: hit.alias, limit: keywordCap }), [hit], deps);
  return res.ok ? { ok: true, content: compactResult(name, res.content) } : { ok: false, content: res.content };
}
