import { describe, expect, it } from "vitest";
import { insightText } from "@/components/vertical/insight-text";
import { analyzeSocialDaily, analyzeVideos } from "@/lib/verticals/insights";
import { dailyRows, sctx, vctx, videoRows } from "@/lib/verticals/insights/fixtures";
import { buildSystemPrompt } from "./prompt";
import type { SourceInfo } from "./sources";
import { runTool, toolDefs, type ToolDeps } from "./tools";

const ytCols = [
  { name: "Tiêu đề video", type: "string" }, { name: "Ngày đăng", type: "date" }, { name: "Lượt xem", type: "number" },
  { name: "Lượt thích", type: "number" }, { name: "Bình luận", type: "number" }, { name: "Thời lượng (giây)", type: "number" },
];
const mk = (alias: string, name: string, columns: SourceInfo["columns"], kind: SourceInfo["kind"] = "sheet"): SourceInfo => ({ alias, id: `${alias}-id`, name, kind, columns, rowCount: 10, syncedAt: null, workspaceId: "w" });
const yt = mk("s1", "Kênh YouTube", ytCols);
const plain = mk("s2", "Sổ tay", [{ name: "A", type: "string" }, { name: "B", type: "number" }]);
const orders = mk("s3", "Đơn hàng đa kênh", [{ name: "Kênh", type: "string" }], "orders");

const ytReport = analyzeVideos(vctx(videoRows()));
const dailyReport = analyzeSocialDaily(sctx(dailyRows()));
const deps: ToolDeps = {
  query: async () => { throw new Error("không dùng"); },
  insights: async (s) => (s.alias === "s1" ? ytReport : s.alias === "s4" ? dailyReport : null),
};
const names = (defs: ReturnType<typeof toolDefs>) => defs.map((d) => d.function.name);

describe("channel_insights: có khi nào", () => {
  it("chỉ gửi cho subdomain social và khi có nguồn mà engine nhận ra", () => {
    expect(names(toolDefs([yt], { insights: true }))).toContain("channel_insights");
    expect(names(toolDefs([yt]))).not.toContain("channel_insights"); // không phải social
    expect(names(toolDefs([plain], { insights: true }))).not.toContain("channel_insights"); // nguồn không nhận ra
    expect(names(toolDefs([orders], { insights: true }))).not.toContain("channel_insights"); // nguồn đơn hàng
  });
  it("lời nhắc của social nhắc AI gọi công cụ trước và nói nhận định là tương quan", () => {
    const p = buildSystemPrompt({ sources: [yt], lang: "vi", vertical: "social" });
    expect(p).toContain("channel_insights");
    expect(p).toContain("tương quan");
    expect(buildSystemPrompt({ sources: [yt], lang: "vi", vertical: "ad" })).not.toContain("channel_insights");
  });
});

describe("channel_insights: kết quả", () => {
  it("trả đúng các nhận định và thẻ số liệu như trang hiện, cùng câu chữ", async () => {
    const r = await runTool("channel_insights", JSON.stringify({ source: "s1" }), [yt], deps);
    expect(r.ok).toBe(true);
    const j = JSON.parse(r.content);
    expect(j.source).toBe("s1");
    expect(j.findings.length).toBeGreaterThan(0);
    // Nhận định đầu tiên khớp từng chữ với câu chữ trên trang (cùng insightText).
    const first = ytReport.insights[0]!;
    expect(j.findings[0].title).toBe(insightText(first).title);
    expect(j.findings[0].detail).toBe(insightText(first).detail.join(" "));
    expect(j.findings[0].suggested_test).toBe(insightText(first).tryIt);
    expect(j.metrics.map((m: { name: string }) => m.name)).toContain("Số video");
    expect(j.tables.some((t: { name: string }) => t.name === "video_noi_bat")).toBe(true);
    expect(j.reading_notes).toContain("TƯƠNG QUAN");
    expect(r.content).not.toMatch(/undefined|NaN/);
  });
  it("số liệu theo ngày: có bảng từng nền tảng và ghi chú dữ liệu ngắn khi thiếu cột", async () => {
    const s4 = mk("s4", "FB + TikTok", []);
    const j = JSON.parse((await runTool("channel_insights", JSON.stringify({ source: "s4" }), [s4], deps)).content);
    const t = j.tables.find((x: { name: string }) => x.name === "tung_nen_tang");
    expect(t.platforms.map((p: { platform: string }) => p.platform).sort()).toEqual(["Facebook", "TikTok"]);
    expect(j.kind).toContain("theo ngày");
  });
  it("nguồn không nhận ra, thiếu deps hay tên nguồn sai đều trả LỖI để AI tự sửa, không ném", async () => {
    const bad = await runTool("channel_insights", JSON.stringify({ source: "s2" }), [yt, plain], deps);
    expect(bad.ok).toBe(false);
    expect(bad.content).toMatch(/^LỖI/);
    expect(bad.content).toContain("query_data");
    expect((await runTool("channel_insights", JSON.stringify({ source: "zz" }), [yt], deps)).content).toMatch(/^LỖI/);
    expect((await runTool("channel_insights", JSON.stringify({ source: "s1" }), [yt], { query: deps.query })).content).toMatch(/^LỖI/);
    expect((await runTool("channel_insights", "{}", [yt], deps)).ok).toBe(false);
  });
  it("giới hạn kích thước: tối đa 14 nhận định và nội dung gọn", async () => {
    const r = await runTool("channel_insights", JSON.stringify({ source: "s1" }), [yt], deps);
    expect(JSON.parse(r.content).findings.length).toBeLessThanOrEqual(14);
    expect(r.content.length).toBeLessThan(7000);
  });
});
