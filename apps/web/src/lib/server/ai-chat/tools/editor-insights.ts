import { insightProfile } from "@/lib/verticals/insights";
import type { VerticalId } from "@/lib/verticals/registry";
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
  /** Nguồn dùng cho channel_insights (danh sách video, số liệu mạng xã hội, báo cáo quảng cáo, GA4 hoặc Search Console). */
  insights: SourceInfo | null;
  /** Subdomain mà hồ sơ phân tích của nguồn `insights` thuộc về (social, ad hoặc digital). */
  vertical: VerticalId | null;
  /** Nguồn là danh sách video YouTube, dùng cho video_performance. */
  video: SourceInfo | null;
}

const VERTICAL_ORDER: VerticalId[] = ["social", "ad", "digital"];

/**
 * Nguồn đầu tiên mà engine phân tích nhận ra (theo thứ tự dashboard liệt kê), tách riêng cho nguồn video. Editor không gắn với subdomain
 * nên thử lần lượt social, quảng cáo, website/SEO (subdomain đang mở, nếu có, được thử trước). Nguồn đơn hàng không tham gia.
 */
export function recognise(sources: SourceInfo[], prefer?: VerticalId | null): Recognised {
  const order = prefer && VERTICAL_ORDER.includes(prefer) ? [prefer, ...VERTICAL_ORDER.filter((v) => v !== prefer)] : VERTICAL_ORDER;
  let insights: SourceInfo | null = null;
  let vertical: VerticalId | null = null;
  let video: SourceInfo | null = null;
  for (const s of sources) {
    if (s.kind !== "sheet") continue;
    for (const v of order) {
      const p = insightProfile(v, s.columns as never);
      if (!p) continue;
      if (!insights) {
        insights = s;
        vertical = v;
      }
      if (v === "social" && p.id === "youtube") video ??= s;
      break;
    }
  }
  return { insights, vertical, video };
}

const SOCIAL_PROMPT = `

Phân tích kênh: nguồn dữ liệu của dashboard là số liệu kênh mạng xã hội, Cerno đã tính sẵn bản phân tích. Với câu hỏi về xu hướng, nên làm nội dung gì, nên đăng khi nào, video/từ khoá nào hiệu quả, so sánh nền tảng, hãy GỌI công cụ trước rồi dùng NGUYÊN số liệu trong kết quả (đừng tự tính lại):
- channel_insights: các nhận định chính, chỉ số, việc nên thử.
- video_performance (nếu có): view=videos (từng video, vs_normal = lượt xem so với mức bình thường của kênh), keywords (từ khoá trong tiêu đề, lift = trung vị khi có / khi không), factors (độ dài, thứ đăng, kiểu tiêu đề), video (một video, tham số title).
Quy tắc: nhận định là TƯƠNG QUAN, không phải nguyên nhân (nói "có vẻ", "đi cùng với", nêu số video của nhóm); nhóm dưới 3 video (reliable=false) chỉ là gợi ý; video đăng chưa đủ 21 ngày không đem so; không có nhận định nào về một chủ đề nghĩa là chưa đủ dữ liệu, đừng kết luận kênh không có vấn đề; đề xuất cuối là việc THỬ cụ thể kèm cách đo, không hứa chắc kết quả.`;

const AD_PROMPT = `

Phân tích quảng cáo: nguồn dữ liệu của dashboard là báo cáo quảng cáo, Cerno đã tính sẵn bản phân tích chi tiêu. Với câu hỏi về tiền quảng cáo đi đâu, chiến dịch nào nên giảm hay tăng, hiệu quả đang tốt lên hay xấu đi, GỌI channel_insights trước rồi dùng NGUYÊN số liệu trong kết quả (đừng tự tính lại). Số tiền "có thể thêm" là ƯỚC TÍNH kèm giả định: nói "khoảng", đề xuất thử 10-20% rồi đo lại. Khi người dùng hỏi "chi X đồng trong N ngày thì thu về bao nhiêu", gọi channel_insights với budget (đồng) và days, rồi trả lời bằng KHOẢNG thấp-cao kèm mức tin cậy và câu "ước tính từ số liệu chi tiêu của bạn, không phải cam kết"; doanh thu chưa trừ giá vốn và phí nên không gọi là lãi. Không có nhận định nào nghĩa là chưa đủ dữ liệu, không phải là không có vấn đề.`;

const DIGITAL_PROMPT = `

Phân tích website/SEO: nguồn dữ liệu của dashboard là báo cáo Google Analytics 4 hoặc Search Console, Cerno đã tính sẵn bản phân tích. Với câu hỏi về lượt truy cập, chuyển đổi, nguồn nào tốt, trang nào cần sửa, từ khoá nào nên đẩy, GỌI channel_insights trước rồi dùng NGUYÊN số liệu trong kết quả (đừng tự tính lại). Số lượt "có thể thêm" là ƯỚC TÍNH theo tỷ lệ nhấp phổ biến hoặc đã chiết khấu: nói "khoảng"; nhận định là TƯƠNG QUAN, không phải nguyên nhân; đề xuất là việc THỬ kèm cách đo. Không có nhận định nào nghĩa là chưa đủ dữ liệu, không phải là không có vấn đề.`;

/** Lời nhắc của khung chat editor theo subdomain mà nguồn thuộc về (mặc định social như trước). */
export function editorInsightPrompt(vertical: VerticalId | null | undefined): string {
  return vertical === "ad" ? AD_PROMPT : vertical === "digital" ? DIGITAL_PROMPT : SOCIAL_PROMPT;
}
export const EDITOR_INSIGHT_PROMPT = SOCIAL_PROMPT;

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

const SOCIAL_INSIGHTS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "channel_insights",
    description: "Bản phân tích kênh đã tính sẵn của dashboard: nhận định chính (xu hướng, nội dung hiệu quả, thời điểm đăng, so sánh nền tảng), chỉ số và việc nên thử.",
    parameters: { type: "object", properties: {} },
  },
};

const AD_INSIGHTS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "channel_insights",
    description: "Phân tích chi tiêu quảng cáo đã tính sẵn của dashboard: tiền thất thoát, nên dồn ngân sách đâu, so sánh nền tảng, xu hướng, chiến dịch bị nhàm. Truyền budget (đồng) và days để ước tính KHOẢNG doanh thu thu về nếu chi số tiền đó.",
    parameters: {
      type: "object",
      properties: {
        budget: { type: "number", description: "Tổng tiền định chi (đồng) để ước tính." },
        days: { type: "integer", description: "Số ngày chi khoản đó (mặc định 30)." },
      },
    },
  },
};

const DIGITAL_INSIGHTS_DEF: ToolDef = {
  type: "function",
  function: {
    name: "channel_insights",
    description: "Phân tích website và SEO đã tính sẵn của dashboard: nguồn truy cập đáng đầu tư hoặc kém, trang mất khách, từ khoá gần top, từ khoá mất lượt nhấp, số lượt có thể thêm và việc nên thử.",
    parameters: { type: "object", properties: {} },
  },
};

/** Công cụ gửi cho model: channel_insights khi có nguồn nhận ra (mô tả theo subdomain); thêm video_performance khi có nguồn video. */
export function editorInsightDefs(rec: Recognised): ToolDef[] {
  const defs: ToolDef[] = [];
  if (rec.insights) defs.push(rec.vertical === "ad" ? AD_INSIGHTS_DEF : rec.vertical === "digital" ? DIGITAL_INSIGHTS_DEF : SOCIAL_INSIGHTS_DEF);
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
    // Báo cáo quảng cáo có nhận định dài hơn: thu dần (ít nhận định, câu ngắn hơn, bớt chỉ số) cho tới khi vừa ngân sách, để JSON luôn đủ cấu trúc.
    const full = { metrics: (j.metrics as unknown[] | undefined) ?? [], findings: (j.findings as Record<string, unknown>[] | undefined) ?? [] };
    const STEPS: { findings: number; detail: number; metrics: number }[] = [{ findings: 5, detail: 230, metrics: 6 }, { findings: 4, detail: 170, metrics: 5 }, { findings: 3, detail: 120, metrics: 4 }, { findings: 3, detail: 80, metrics: 3 }];
    j.reading_notes = "Tương quan, không phải nguyên nhân; số 'có thể thêm' là ước tính. Thiếu nhận định = chưa đủ dữ liệu.";
    const be0 = j.budget_estimate as { scopes?: unknown[]; caveat?: unknown } | undefined;
    if (be0 && typeof be0 === "object") {
      if (Array.isArray(be0.scopes)) be0.scopes = be0.scopes.slice(0, 3);
      be0.caveat = "Ước tính từ chi tiêu gần đây của chính người dùng; luôn nêu KHOẢNG và mức tin cậy, không phải cam kết.";
    }
    for (const [i, st] of STEPS.entries()) {
      j.metrics = full.metrics.slice(0, st.metrics);
      j.findings = full.findings.slice(0, st.findings).map((f) => ({ ...f, detail: trim(f.detail, st.detail) }));
      if (i === STEPS.length - 1) delete j.notes;
      if (JSON.stringify(j).length <= EDITOR_RESULT_CHARS) break;
    }
    return JSON.stringify(j).length <= EDITOR_RESULT_CHARS ? JSON.stringify(j) : `${JSON.stringify(j).slice(0, EDITOR_RESULT_CHARS)}…(đã cắt bớt)`;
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
export async function runEditorInsightTool(name: string, rawArgs: unknown, sources: SourceInfo[], deps: ToolDeps, prefer?: VerticalId | null): Promise<{ ok: boolean; content: string }> {
  if (!EDITOR_INSIGHT_TOOLS.has(name)) return { ok: false, content: `LỖI: Không có công cụ "${name}".` };
  const rec = recognise(sources, prefer);
  const hit = name === "video_performance" ? rec.video : rec.insights;
  if (!hit) return { ok: false, content: "LỖI: Nguồn dữ liệu của dashboard này không phải số liệu kênh, báo cáo quảng cáo, GA4 hay Search Console mà Cerno phân tích được." };
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
  const limit = typeof args.limit === "number" ? Math.min(6, Math.max(1, Math.floor(args.limit))) : 5;
  const keywordCap = args.view === "keywords" ? Math.min(limit, 4) : limit;
  const res = await runTool(name, JSON.stringify({ ...args, source: hit.alias, limit: keywordCap }), [hit], { ...deps, vertical: name === "video_performance" ? "social" : rec.vertical });
  return res.ok ? { ok: true, content: compactResult(name, res.content) } : { ok: false, content: res.content };
}
