import { describe, expect, it } from "vitest";
import { parseVideos } from "@/lib/verticals/insights/video";
import { prepare } from "@/lib/verticals/insights/video-deep";
import { vctx, videoRows } from "@/lib/verticals/insights/fixtures";
import { buildSystemPrompt } from "./prompt";
import type { SourceInfo } from "./sources";
import { runTool, toolDefs, type ToolDeps } from "./tools";

const ytCols = [
  { name: "Tiêu đề video", type: "string" }, { name: "Ngày đăng", type: "date" }, { name: "Lượt xem", type: "number" },
  { name: "Lượt thích", type: "number" }, { name: "Bình luận", type: "number" }, { name: "Thời lượng (giây)", type: "number" },
];
const mk = (alias: string, columns: SourceInfo["columns"]): SourceInfo => ({ alias, id: `${alias}-id`, name: alias, kind: "sheet", columns, rowCount: 10, syncedAt: null, workspaceId: "w" });
const yt = mk("s1", ytCols);
const daily = mk("s2", [{ name: "Ngày", type: "date" }, { name: "Nền tảng", type: "string" }, { name: "Lượt tiếp cận", type: "number" }, { name: "Lượt tương tác", type: "number" }]);
const prepared = prepare(parseVideos(vctx(videoRows())));
const deps: ToolDeps = { query: async () => { throw new Error("không dùng"); }, videos: async (s) => (s.alias === "s1" ? prepared : null) };
const call = async (args: unknown, sources = [yt], d: ToolDeps = deps) => runTool("video_performance", JSON.stringify(args), sources, d);
const names = (defs: ReturnType<typeof toolDefs>) => defs.map((d) => d.function.name);

describe("video_performance: có khi nào", () => {
  it("chỉ gửi cho social và chỉ với nguồn là danh sách video (không phải số liệu theo ngày)", () => {
    expect(names(toolDefs([yt], { videos: true }))).toContain("video_performance");
    expect(names(toolDefs([yt]))).not.toContain("video_performance");
    expect(names(toolDefs([daily], { videos: true }))).not.toContain("video_performance");
  });
  it("lời nhắc dặn cách đọc: vs_normal, bỏ video mới, nhóm nhỏ chỉ là gợi ý, đừng khẳng định nguyên nhân", () => {
    const sp = buildSystemPrompt({ sources: [yt], lang: "vi", vertical: "social" });
    for (const t of ["video_performance", "vs_normal", "21 ngày", "reliable=false", "đi cùng với"]) expect(sp, t).toContain(t);
  });
});

describe("video_performance: kết quả", () => {
  it("view=videos: video hiệu quả nhất trước, có vs_normal/hạng, không lộ video chưa chín", async () => {
    const r = await call({ source: "s1", view: "videos", limit: 5 });
    expect(r.ok).toBe(true);
    const j = JSON.parse(r.content);
    expect(j.videos.length).toBe(5);
    expect(j.videos[0].vs_normal).toBeGreaterThanOrEqual(j.videos[1].vs_normal);
    expect(j.videos[0].rank_among_mature).toBeGreaterThanOrEqual(1);
    expect(j.videos[0].weekday).toMatch(/Thứ|Chủ nhật/);
    expect(j.caveat).toContain("TRUNG VỊ");
  });
  it("view=keywords: có từ khoá hiệu quả nhất kèm số video và lift", async () => {
    const j = JSON.parse((await call({ source: "s1", view: "keywords" })).content);
    const review = j.best_keywords.find((k: { keyword: string }) => k.keyword === "review");
    expect(review.lift).toBeGreaterThanOrEqual(2);
    expect(review.videos).toBe(12);
  });
  it("view=factors: độ dài, thứ đăng, kiểu tiêu đề với nhãn đọc được và cờ reliable", async () => {
    const j = JSON.parse((await call({ source: "s1", view: "factors" })).content);
    expect(j.by_duration.find((x: { group: string }) => x.group === "10–20 phút").vs_rest).toBeGreaterThan(1.5);
    expect(j.by_weekday[0].group).toMatch(/Thứ|Chủ nhật/);
    expect(j.by_title_style.some((x: { group: string }) => x.group === "có chữ số")).toBe(true);
    expect(typeof j.by_duration[0].reliable).toBe("boolean");
  });
  it("view=video: một video cụ thể; khớp nhiều thì trả danh sách; thiếu title thì LỖI", async () => {
    const one = JSON.parse((await call({ source: "s1", view: "video", title: "Review số 25" })).content);
    expect(one.found).toBe(true);
    expect(one.video.title).toBe("Review số 25");
    expect(one.most_similar_videos.length).toBeGreaterThan(0);
    const many = JSON.parse((await call({ source: "s1", view: "video", title: "review" })).content);
    expect(many.found).toBe(false);
    expect(many.candidates.length).toBeGreaterThan(1);
    expect((await call({ source: "s1", view: "video" })).content).toMatch(/^LỖI/);
  });
  it("ít video thì nói thẳng chưa so sánh được, không bịa", async () => {
    const few = prepare(parseVideos(vctx(videoRows(6))));
    const j = JSON.parse((await call({ source: "s1", view: "keywords" }, [yt], { ...deps, videos: async () => few })).content);
    expect(j.note).toContain("dưới 8 video");
    expect(j.best_keywords).toBeUndefined();
  });
  it("nguồn không phải danh sách video, thiếu deps, tham số sai đều trả LỖI, không ném", async () => {
    expect((await call({ source: "s2", view: "videos" }, [yt, daily])).content).toMatch(/^LỖI/);
    expect((await call({ source: "s1", view: "videos" }, [yt], { query: deps.query })).content).toMatch(/^LỖI/);
    expect((await call({ source: "s1", view: "bậy" })).ok).toBe(false);
  });
  it("kết quả gọn và không có undefined/NaN", async () => {
    for (const view of ["videos", "keywords", "factors"]) {
      const r = await call({ source: "s1", view, limit: 20 });
      expect(r.content.length, view).toBeLessThan(9000);
      expect(r.content, view).not.toMatch(/undefined|NaN/);
    }
  });
});
