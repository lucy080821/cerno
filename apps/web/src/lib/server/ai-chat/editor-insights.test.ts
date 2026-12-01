import { describe, expect, it } from "vitest";
import { analyzeSocialDaily, analyzeVideos } from "@/lib/verticals/insights";
import { dailyRows, sctx, vctx, videoRows } from "@/lib/verticals/insights/fixtures";
import { parseVideos } from "@/lib/verticals/insights/video";
import { prepare } from "@/lib/verticals/insights/video-deep";
import { compactResult, editorInsightDefs, EDITOR_INSIGHT_PROMPT, EDITOR_RESULT_CHARS, recognise, runEditorInsightTool } from "./tools/editor-insights";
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
    expect(recognise([junk, orders])).toEqual({ insights: null, video: null });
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
