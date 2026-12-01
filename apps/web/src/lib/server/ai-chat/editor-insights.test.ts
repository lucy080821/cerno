import { describe, expect, it } from "vitest";
import { analyzeAds, analyzeSeo, analyzeSocialDaily, analyzeVideos, analyzeWeb } from "@/lib/verticals/insights";
import { adCtx, adRows, dailyRows, qctx, sctx, seoRows, vctx, videoRows, wctx, webRows } from "@/lib/verticals/insights/fixtures";
import { parseVideos } from "@/lib/verticals/insights/video";
import { prepare } from "@/lib/verticals/insights/video-deep";
import { compactResult, editorInsightDefs, editorInsightPrompt, EDITOR_INSIGHT_PROMPT, EDITOR_RESULT_CHARS, recognise, runEditorInsightTool } from "./tools/editor-insights";
import type { SourceInfo } from "./sources";
import type { ToolDeps } from "./tools";

const mk = (alias: string, name: string, columns: SourceInfo["columns"], kind: SourceInfo["kind"] = "sheet"): SourceInfo => ({ alias, id: `${alias}-id`, name, kind, columns, rowCount: 10, syncedAt: null, workspaceId: "w" });
const yt = mk("s1", "Kênh YouTube", [
  { name: "Tiêu đề video", type: "string" }, { name: "Ngày đăng", type: "date" }, { name: "Lượt xem", type: "number" },
  { name: "Lượt thích", type: "number" }, { name: "Bình luận", type: "number" }, { name: "Thời lượng (giây)", type: "number" },
]);
const daily = mk("s2", "FB + TikTok", [{ name: "Ngày", type: "date" }, { name: "Nền tảng", type: "string" }, { name: "Lượt tiếp cận", type: "number" }, { name: "Lượt tương tác", type: "number" }]);
const junk = mk("s3", "Sổ tay", [{ name: "A", type: "string" }]);
const orders = mk("s4", "Đơn hàng đa kênh", [{ name: "Kênh", type: "string" }], "orders");

const prepared = prepare(parseVideos(vctx(videoRows())));
const deps: ToolDeps = {
  query: async () => { throw new Error("không dùng"); },
  insights: async (s) => (s.id === yt.id ? analyzeVideos(vctx(videoRows())) : s.id === daily.id ? analyzeSocialDaily(sctx(dailyRows())) : null),
  videos: async (s) => (s.id === yt.id ? prepared : null),
};

describe("recognise và công cụ gửi cho model", () => {
  it("chọn nguồn đầu tiên nhận ra; video_performance chỉ với nguồn video; bỏ qua nguồn lạ và đơn hàng", () => {
    expect(recognise([junk, orders])).toEqual({ insights: null, vertical: null, video: null });
    expect(recognise([junk, daily, yt])).toMatchObject({ insights: { alias: "s2" }, video: { alias: "s1" } });
    expect(recognise([daily])).toMatchObject({ insights: { alias: "s2" }, video: null });
  });
  it("định nghĩa gọn, không có tham số source (server tự chọn) và nhắc quy tắc đọc kết quả", () => {
    const names = (r: ReturnType<typeof recognise>) => editorInsightDefs(r).map((d) => d.function.name);
    expect(names(recognise([yt]))).toEqual(["channel_insights", "video_performance"]);
    expect(names(recognise([daily]))).toEqual(["channel_insights"]);
    expect(names(recognise([junk]))).toEqual([]);
    for (const d of editorInsightDefs(recognise([yt]))) expect(JSON.stringify(d.function.parameters)).not.toContain('"source"');
    expect(JSON.stringify(editorInsightDefs(recognise([yt]))).length).toBeLessThan(1800); // ngân sách token chặt
    expect(EDITOR_INSIGHT_PROMPT).toContain("TƯƠNG QUAN");
    expect(EDITOR_INSIGHT_PROMPT).toContain("21 ngày");
  });
});

describe("runEditorInsightTool", () => {
  it("channel_insights: nhận định như trang Hỏi AI nhưng rút gọn, không còn bảng, tối đa 5 nhận định", async () => {
    const r = await runEditorInsightTool("channel_insights", {}, [junk, yt], deps);
    expect(r.ok).toBe(true);
    const j = JSON.parse(r.content);
    expect(j.findings.length).toBeGreaterThan(0);
    expect(j.findings.length).toBeLessThanOrEqual(5);
    expect(j.tables).toBeUndefined();
    expect(j.source).toBeUndefined();
    expect(r.content.length).toBeLessThanOrEqual(EDITOR_RESULT_CHARS + 20);
  });
  it("video_performance: 4 chế độ chạy được, kết quả rút gọn, giới hạn số dòng ≤ 6", async () => {
    const list = await runEditorInsightTool("video_performance", { view: "videos", limit: 50 }, [yt], deps);
    expect(JSON.parse(list.content).videos.length).toBeLessThanOrEqual(6);
    const kw = JSON.parse((await runEditorInsightTool("video_performance", { view: "keywords", limit: 9 }, [yt], deps)).content);
    expect(kw.best_keywords.length).toBeLessThanOrEqual(4);
    expect(kw.best_keywords[0].examples).toBeUndefined();
    const f = JSON.parse((await runEditorInsightTool("video_performance", { view: "factors" }, [yt], deps)).content);
    expect(f.by_duration.length).toBeGreaterThan(0);
    const one = JSON.parse((await runEditorInsightTool("video_performance", { view: "video", title: "Review số 25" }, [yt], deps)).content);
    expect(one.found).toBe(true);
    for (const c of [list.content]) expect(c.length).toBeLessThanOrEqual(EDITOR_RESULT_CHARS + 20);
  });
  it("lỗi trả 'LỖI' để model sửa, không ném: nguồn lạ, công cụ lạ, video khi chỉ có số liệu theo ngày, tham số sai", async () => {
    expect((await runEditorInsightTool("channel_insights", {}, [junk], deps)).content).toMatch(/^LỖI/);
    expect((await runEditorInsightTool("xoa_het", {}, [yt], deps)).content).toMatch(/^LỖI/);
    expect((await runEditorInsightTool("video_performance", { view: "videos" }, [daily], deps)).ok).toBe(false);
    expect((await runEditorInsightTool("video_performance", { view: "bậy" }, [yt], deps)).ok).toBe(false);
    expect((await runEditorInsightTool("video_performance", "không phải object", [yt], deps)).ok).toBe(false);
  });
});

describe("compactResult", () => {
  it("cắt kết quả quá dài và không làm hỏng JSON nhỏ", () => {
    const big = JSON.stringify({ findings: Array.from({ length: 30 }, (_, i) => ({ title: `t${i}`, detail: "x".repeat(900) })), metrics: [] });
    expect(compactResult("channel_insights", big).length).toBeLessThanOrEqual(EDITOR_RESULT_CHARS + 20);
    expect(() => JSON.parse(compactResult("video_performance", JSON.stringify({ videos: [] })))).not.toThrow();
    expect(compactResult("channel_insights", "không phải JSON").length).toBeGreaterThan(0);
  });
});

const adSrc = mk("s5", "Báo cáo Ads", [
  { name: "Ngày", type: "date" }, { name: "Nền tảng", type: "string" }, { name: "Chiến dịch", type: "string" }, { name: "Chi phí", type: "number" },
  { name: "Lượt hiển thị", type: "number" }, { name: "Lượt nhấp", type: "number" }, { name: "Lượt chuyển đổi", type: "number" }, { name: "Doanh thu từ quảng cáo", type: "number" },
]);
const gscSrc = mk("s6", "Search Console", [
  { name: "Ngày", type: "date" }, { name: "Từ khóa", type: "string" }, { name: "Lượt nhấp", type: "number" }, { name: "Lượt hiển thị", type: "number" }, { name: "Vị trí trung bình", type: "number" },
]);
const ga4Src = mk("s7", "GA4", [
  { name: "Ngày", type: "date" }, { name: "Nguồn truy cập", type: "string" }, { name: "Trang", type: "string" }, { name: "Lượt truy cập", type: "number" }, { name: "Tỷ lệ thoát (%)", type: "number" }, { name: "Chuyển đổi", type: "number" },
]);
const seen: (string | undefined)[] = [];
const moneyDeps: ToolDeps = {
  query: async () => { throw new Error("không dùng"); },
  insights: async (s, v) => { seen.push(v); return s.id === adSrc.id ? analyzeAds(adCtx(adRows())) : s.id === gscSrc.id ? analyzeSeo(qctx(seoRows())) : s.id === ga4Src.id ? analyzeWeb(wctx(webRows())) : null; },
};

describe("khung chat editor với nguồn quảng cáo và website", () => {
  it("nhận ra đúng subdomain của nguồn; nguồn đầu tiên nhận ra thắng; subdomain đang mở được thử trước", () => {
    expect(recognise([adSrc])).toMatchObject({ vertical: "ad", insights: { alias: "s5" }, video: null });
    expect(recognise([gscSrc])).toMatchObject({ vertical: "digital" });
    expect(recognise([ga4Src])).toMatchObject({ vertical: "digital" });
    expect(recognise([junk, yt, adSrc])).toMatchObject({ vertical: "social", insights: { alias: "s1" } });
    expect(recognise([adSrc, yt])).toMatchObject({ vertical: "ad", insights: { alias: "s5" }, video: { alias: "s1" } });
    // Cột của báo cáo quảng cáo cũng khớp hồ sơ Search Console; subdomain đang mở quyết định khi hai bên cùng nhận ra.
    expect(recognise([adSrc], "digital")).toMatchObject({ vertical: "digital" });
    expect(recognise([adSrc], "ad")).toMatchObject({ vertical: "ad" });
  });
  it("định nghĩa riêng từng subdomain, gọn: quảng cáo có budget và days, các loại khác không có tham số", () => {
    const ad = editorInsightDefs(recognise([adSrc]));
    expect(ad.map((d) => d.function.name)).toEqual(["channel_insights"]);
    expect(Object.keys((ad[0]!.function.parameters as { properties: object }).properties)).toEqual(["budget", "days"]);
    const dg = editorInsightDefs(recognise([gscSrc]));
    expect(JSON.stringify(dg[0]!.function.parameters)).toBe('{"type":"object","properties":{}}');
    for (const defs of [ad, dg]) expect(JSON.stringify(defs).length).toBeLessThan(1000);
  });
  it("lời nhắc riêng từng subdomain; ad nhắc ướm theo ngân sách bằng KHOẢNG, không gọi doanh thu là lãi", () => {
    expect(editorInsightPrompt("ad")).toContain("budget");
    expect(editorInsightPrompt("ad")).toContain("KHOẢNG");
    expect(editorInsightPrompt("ad")).toContain("lãi");
    expect(editorInsightPrompt("digital")).toContain("TƯƠNG QUAN");
    expect(editorInsightPrompt("social")).toBe(EDITOR_INSIGHT_PROMPT);
    expect(editorInsightPrompt(null)).toBe(EDITOR_INSIGHT_PROMPT);
    for (const v of ["ad", "digital", "social"] as const) expect(editorInsightPrompt(v).length).toBeLessThan(1500);
  });
  it("ad: công cụ chạy với đúng subdomain, kết quả rút gọn và giữ ước tính theo ngân sách (tối đa 3 phạm vi)", async () => {
    seen.length = 0;
    const r = await runEditorInsightTool("channel_insights", { budget: 30_000_000, days: 30 }, [adSrc], moneyDeps);
    expect(r.ok).toBe(true);
    expect(seen).toEqual(["ad"]);
    const j = JSON.parse(r.content);
    expect(j.findings.length).toBeGreaterThan(0);
    expect(j.findings.length).toBeLessThanOrEqual(5);
    expect(j.tables).toBeUndefined();
    expect(j.budget_estimate.scopes.length).toBeLessThanOrEqual(3);
    expect(j.budget_estimate.scopes[0].low).toBeLessThan(j.budget_estimate.scopes[0].high);
    expect(j.budget_estimate.caveat).toContain("KHOẢNG");
    expect(r.content.length).toBeLessThanOrEqual(EDITOR_RESULT_CHARS + 20);
    expect(r.content).not.toMatch(/undefined|NaN|Infinity/);
  });
  it("ad: không truyền budget thì không có ước tính; budget sai bị từ chối", async () => {
    expect(JSON.parse((await runEditorInsightTool("channel_insights", {}, [adSrc], moneyDeps)).content).budget_estimate).toBeUndefined();
    expect((await runEditorInsightTool("channel_insights", { budget: -1 }, [adSrc], moneyDeps)).ok).toBe(false);
  });
  it("digital: Search Console và GA4 đều chạy, kết quả vừa ngân sách", async () => {
    seen.length = 0;
    for (const src of [gscSrc, ga4Src]) {
      const r = await runEditorInsightTool("channel_insights", {}, [src], moneyDeps);
      expect(r.ok).toBe(true);
      expect(r.content.length).toBeLessThanOrEqual(EDITOR_RESULT_CHARS + 20);
      expect(JSON.parse(r.content).findings.length).toBeGreaterThan(0);
    }
    expect(seen).toEqual(["digital", "digital"]);
  });
  it("video_performance luôn chạy với hồ sơ social dù dashboard còn nguồn khác", async () => {
    const r = await runEditorInsightTool("video_performance", { view: "factors" }, [adSrc, yt], { ...deps, insights: moneyDeps.insights });
    expect(r.ok).toBe(true);
  });
  it("nguồn không nhận ra: LỖI nêu đủ các loại báo cáo hợp lệ", async () => {
    const r = await runEditorInsightTool("channel_insights", {}, [junk], moneyDeps);
    expect(r.ok).toBe(false);
    expect(r.content).toMatch(/quảng cáo/);
    expect(r.content).toMatch(/Search Console/);
  });
});
