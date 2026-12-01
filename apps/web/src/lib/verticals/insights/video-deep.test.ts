import { describe, expect, it } from "vitest";
import type { Row } from "@dashboard/chart-engine";
import { addDays } from "../todos/helpers";
import { TODAY, vctx, videoRows } from "./fixtures";
import { factorTable, keywordTable, prepare, videoDetail, videoList } from "./video-deep";
import { parseVideos } from "./video";

const prep = (rows: Row[]) => prepare(parseVideos(vctx(rows)));
const p = prep(videoRows());

describe("prepare", () => {
  it("mức bình thường là trung vị video đã chín trong 1 năm; video quá mới không tính", () => {
    expect(p.base).toBeGreaterThan(0);
    expect(p.mature.every((v) => v.age >= 21)).toBe(true);
    const withYoung = prep([...videoRows(), { T: "Mới", D: addDays(TODAY, -3), V: 5, L: 0, C: 0, S: 300 }]);
    expect(withYoung.mature.length).toBe(p.mature.length);
    expect(withYoung.base).toBe(p.base);
  });
  it("ít video thì chưa có mức bình thường (không đoán)", () => {
    expect(prep(videoRows(5)).base).toBe(0);
  });
});

describe("videoList", () => {
  it("mặc định bỏ video chưa chín; gồm khi include_young; vs_normal và hạng đúng", () => {
    const rows = [...videoRows(), { T: "Mới tinh", D: addDays(TODAY, -2), V: 99, L: 1, C: 0, S: 300 }];
    const q = prep(rows);
    expect(videoList(q, { sort: "recent", limit: 50 }).rows.some((r) => r.title === "Mới tinh")).toBe(false);
    const young = videoList(q, { sort: "recent", limit: 3, includeYoung: true }).rows[0]!;
    expect(young.title).toBe("Mới tinh");
    expect(young.young).toBe(true);
    expect(young.vsNormal).toBeNull();
    expect(young.rank).toBeNull();
    const best = videoList(q, { sort: "views_desc", limit: 3 }).rows;
    expect(best[0]!.rank).toBe(1);
    expect(best[0]!.views).toBeGreaterThanOrEqual(best[1]!.views);
    expect(best[0]!.vsNormal).toBeGreaterThan(1);
  });
  it("sắp xếp kém nhất trước và lọc theo từ khoá không phân biệt hoa thường và dấu", () => {
    const worst = videoList(p, { sort: "vs_normal_asc", limit: 3 }).rows;
    expect(worst[0]!.vsNormal!).toBeLessThanOrEqual(worst[1]!.vsNormal!);
    const kw = videoList(p, { sort: "views_desc", limit: 50, keyword: "REVIEW" });
    expect(kw.matched).toBe(12);
    expect(kw.rows.every((r) => r.title.startsWith("Review"))).toBe(true);
    expect(videoList(p, { sort: "views_desc", limit: 5, keyword: "meo" }).matched).toBeGreaterThan(0); // "Mẹo" bỏ dấu
  });
});

describe("keywordTable", () => {
  it("từ khoá 'review' đứng đầu với lift cao và có ví dụ video", () => {
    const k = keywordTable(p, { minVideos: 4, limit: 5 });
    expect(k.videosAnalysed).toBeGreaterThanOrEqual(15);
    const review = k.top.find((x) => x.keyword === "review");
    expect(review?.lift).toBeGreaterThanOrEqual(2);
    expect(review?.videos).toBe(12);
    expect(review?.examples.length).toBe(2);
    expect(review!.medianViewsWith).toBeGreaterThan(review!.medianViewsWithout);
  });
  it("dưới 15 video đã chín thì không đưa từ khoá", () => {
    const k = keywordTable(prep(videoRows(14)), { minVideos: 4, limit: 5 });
    expect(k.top).toEqual([]);
    expect(k.bottom).toEqual([]);
  });
});

describe("factorTable", () => {
  const f = factorTable(p);
  it("độ dài 10–20 phút hiệu quả hơn các nhóm khác và đủ mẫu", () => {
    const long = f.duration.find((x) => x.group === "10_20")!;
    expect(long.vsRest!).toBeGreaterThan(1.5);
    expect(long.reliable).toBe(true);
    expect(long.videos).toBeGreaterThanOrEqual(3);
  });
  it("thứ đăng và kiểu tiêu đề có số video từng nhóm; nhóm quá nhỏ bị đánh dấu chưa đáng tin", () => {
    expect(f.weekday.length).toBeGreaterThan(0);
    expect(f.weekday.every((w) => w.videos > 0)).toBe(true);
    expect(f.titleFeatures.some((t) => t.group === "number")).toBe(true);
    const tiny = factorTable(prep(videoRows(10)));
    expect(tiny.weekday.some((w) => !w.reliable)).toBe(true);
  });
});

describe("videoDetail", () => {
  it("một video: hạng, mức so với bình thường, từ khoá và video giống nhất", () => {
    const d = videoDetail(p, "Review số 25");
    expect(d.found).toBe(true);
    if (!d.found) return;
    expect(d.video.title).toBe("Review số 25");
    expect(d.video.rank).not.toBeNull();
    expect(d.normalViews).toBe(Math.round(p.base));
    expect(d.keywords.some((k) => k.keyword === "review")).toBe(true);
    expect(d.similar.length).toBeGreaterThan(0);
    expect(d.similar.every((s) => s.title !== "Review số 25")).toBe(true);
    expect(d.engagementVsMedian).not.toBeNull();
  });
  it("khớp một phần nhiều video thì trả danh sách để chọn; không có thì rỗng", () => {
    const many = videoDetail(p, "review");
    expect(many.found).toBe(false);
    if (!many.found) expect(many.candidates.length).toBeGreaterThan(1);
    const none = videoDetail(p, "không tồn tại xyz");
    expect(none).toEqual({ found: false, candidates: [] });
  });
});
