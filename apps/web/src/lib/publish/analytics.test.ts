import { describe, expect, it } from "vitest";
import { analyze, median } from "./analytics";

const NOW = Date.parse("2026-12-24T10:00:00Z"); // thứ Năm
const ago = (d: number) => new Date(NOW - d * 86400_000).toISOString();
type P = Parameters<typeof analyze>[0][number];
const post = (id: string, p: Partial<P>): P => ({ id, platform: "youtube", status: "published", scheduledAt: null, publishedAt: ago(1), attempts: 1, lastError: null, stats: null, ...p });

describe("analyze", () => {
  it("bài chưa có số không bị coi là 0 lượt xem; tương tác chỉ tính bài có lượt xem", () => {
    const r = analyze([post("a", { stats: { views: 100, likes: 4, comments: 1 } }), post("b", { stats: { likes: 50 } }), post("c", {})], 30, NOW);
    expect(r.totals).toMatchObject({ posts: 3, measured: 1, views: 100, likes: 54, comments: 1, shares: null, avgViews: 100, engagement: 5 });
    expect(analyze([post("c", {})], 30, NOW).totals).toMatchObject({ views: null, avgViews: null, engagement: null });
  });
  it("tỉ lệ thành công, kỳ trước, độ trễ, quá giờ, lỗi gộp", () => {
    const r = analyze([
      post("a", { scheduledAt: new Date(Date.parse(ago(1)) - 4 * 60_000).toISOString() }),
      post("b", { publishedAt: ago(10) }),
      post("c", { status: "failed", publishedAt: null, scheduledAt: ago(2), lastError: "x", attempts: 3 }),
      post("d", { status: "failed", publishedAt: null, scheduledAt: ago(3), lastError: "x" }),
      post("e", { status: "scheduled", publishedAt: null, scheduledAt: ago(1) }),
      post("f", { status: "scheduled", publishedAt: null, scheduledAt: ago(-1) }),
    ], 7, NOW);
    expect(r).toMatchObject({ prevPosts: 1, failed: 2, medianDelay: 4, overdue: 1 });
    expect(r.successRate).toBeCloseTo(33.33, 1);
    expect(r.errors).toEqual([{ platform: "youtube", error: "x", posts: 2, last: ago(2) }]);
    expect(r.platforms[0]).toMatchObject({ posts: 1, failed: 2, retried: 1 });
  });
  it("mốc theo giờ VN: 18:00 UTC là ngày hôm sau, tuần bắt đầu thứ Hai", () => {
    const p = [post("a", { publishedAt: "2026-12-20T18:00:00Z", stats: { views: 7 } })]; // 01:00 thứ Hai 21/12 giờ VN
    expect(analyze(p, 7, NOW).timeline.find((x) => x.views)?.date).toBe("2026-12-21");
    const w = analyze(p, 90, NOW);
    expect(w.timeline.find((x) => x.views)?.date).toBe("2026-12-21");
    expect(w.timeline.every((x) => new Date(x.date).getUTCDay() === 1)).toBe(true);
    expect(w.hours).toEqual([{ hours: "00:00 - 02:59", posts: 1, median: 7, avg: 7 }]);
  });
  it("không có bài: không lỗi, không chia cho 0", () => {
    expect(analyze([], 365, NOW)).toMatchObject({ successRate: null, medianDelay: null, platforms: [], top: [], hours: [] });
    expect(median([1, 3, 2, 4])).toBe(2.5);
  });
});
