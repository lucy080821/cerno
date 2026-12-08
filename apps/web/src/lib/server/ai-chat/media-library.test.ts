import { describe, expect, it } from "vitest";
import { runTool } from "./tools";
import { toolDefs } from "./tools/defs";
import type { MediaData, ToolDeps } from "./tools";
import type { PostItem } from "@/lib/publish/types";
import { buildSystemPrompt } from "./prompt";
import { MEDIA_COPY, aiCopy, AI_COPY } from "@/lib/verticals/ai";

const post = (o: Partial<PostItem>): PostItem => ({
  id: "p", videoId: "v1", videoTitle: "Video 1", platform: "youtube", connectionId: null, accountName: "Kênh A", title: "", caption: "", hashtags: [], options: {},
  consentAt: null, scheduledAt: null, status: "draft", remoteUrl: null, publishedAt: null, attempts: 0, lastError: null, notice: null, stats: null, statsAt: null, ...o,
});
const video = (id: string, title: string, createdAt: string) => ({ id, title, note: "", tags: [], status: "ready", durationSec: 30, width: 1080, height: 1920, createdAt, analysisStatus: "none" as const });

const data: MediaData = {
  videos: [video("v1", "Cách pha cà phê", "2026-12-01T03:00:00Z"), video("v2", "Review ấm đun", "2026-12-02T03:00:00Z"), video("v3", "Chưa đăng gì", "2026-12-03T03:00:00Z")],
  posts: [
    post({ id: "a", videoId: "v1", videoTitle: "Cách pha cà phê", platform: "youtube", status: "published", publishedAt: "2026-12-04T02:00:00Z", stats: { views: 1000, likes: 50, comments: 10 } }),
    post({ id: "b", videoId: "v1", videoTitle: "Cách pha cà phê", platform: "facebook", status: "scheduled", scheduledAt: "2026-12-10T13:30:00Z" }),
    post({ id: "c", videoId: "v2", videoTitle: "Review ấm đun", platform: "tiktok", status: "failed", lastError: "Video quá dài" }),
  ],
};
const deps = (): ToolDeps => ({ query: async () => { throw new Error("không dùng"); }, media: async () => data });
const run = async (args: object) => JSON.parse((await runTool("media_library", JSON.stringify(args), [], deps())).content);

describe("công cụ media_library", () => {
  it("tổng quan đếm đúng video, bài, trạng thái và video chưa đăng", async () => {
    const r = await run({});
    expect(r.videos).toEqual({ total: 3, ready: 3, not_posted_anywhere: 2 });
    expect(r.posts_total).toBe(3);
    expect(r.posts_by_status).toEqual({ "Đã đăng": 1, "Đã hẹn giờ": 1, Lỗi: 1 });
    expect(r.next_scheduled[0]).toMatchObject({ platform: "Facebook Reels", scheduled_at: "2026-12-10 20:30" }); // giờ Việt Nam
    expect(r.failed[0].error).toBe("Video quá dài");
    expect(r.posts_by_platform["YouTube Shorts"]).toMatchObject({ views: 1000, posts_with_stats: 1 });
    expect(r.oldest_unposted_videos.map((v: { title: string }) => v.title)).toEqual(["Review ấm đun", "Chưa đăng gì"]); // cũ nhất trước
  });
  it("video chưa đăng và lọc theo từ khoá không dấu", async () => {
    const r = await run({ view: "videos", not_posted: true });
    expect(r.videos.map((v: { title: string }) => v.title)).toEqual(["Chưa đăng gì", "Review ấm đun"]); // bài lỗi chưa tính là đã đăng
    const k = await run({ view: "videos", keyword: "ca phe" });
    expect(k.videos.map((v: { title: string }) => v.title)).toEqual(["Cách pha cà phê"]);
  });
  it("bài đăng lọc theo nền tảng/trạng thái và sắp theo lượt xem", async () => {
    expect((await run({ view: "posts", status: "failed" })).posts).toHaveLength(1);
    expect((await run({ view: "posts", platform: "facebook" })).posts[0].status).toBe("Đã hẹn giờ");
    const top = await run({ view: "posts", sort: "views_desc" });
    expect(top.posts[0].stats.views).toBe(1000);
    expect(top.posts[0].stats.engagement_rate_pct).toBe(6);
  });
  it("tham số sai thì trả LỖI để AI sửa, thiếu dữ liệu thì không ném lỗi", async () => {
    const bad = await runTool("media_library", JSON.stringify({ view: "nope" }), [], deps());
    expect(bad.ok).toBe(false);
    expect(bad.content).toMatch(/^LỖI/);
    const none = await runTool("media_library", "{}", [], { query: deps().query });
    expect(none.ok).toBe(false);
  });
});

describe("Hỏi AI ở subdomain chỉ còn Đăng bài", () => {
  it("chỉ gửi công cụ media_library kể cả khi không chọn nguồn nào", () => {
    expect(toolDefs([], { media: true }).map((d) => d.function.name)).toEqual(["media_library"]);
    expect(toolDefs([], {})).toEqual([]);
  });
  it("lời nhắc nói về media, không đòi chọn nguồn dữ liệu", () => {
    const p = buildSystemPrompt({ sources: [], lang: "vi", vertical: "social", media: true });
    expect(p).toContain("media_library");
    expect(p).toContain("quản lý nội dung video");
    expect(p).not.toContain("Chưa chọn nguồn dữ liệu nào");
    expect(p).not.toContain("KIẾN THỨC MẠNG XÃ HỘI");
  });
  it("giao diện dùng chữ media cho social, các subdomain khác giữ nguyên", () => {
    expect(aiCopy("social")).toBe(MEDIA_COPY);
    expect(aiCopy("ad")).toBe(AI_COPY.ad);
    expect(aiCopy("ecom")).toBe(AI_COPY.ecom);
    expect(MEDIA_COPY.suggestions.length).toBeGreaterThanOrEqual(6);
  });
});
