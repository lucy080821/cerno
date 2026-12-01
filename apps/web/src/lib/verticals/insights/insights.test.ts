import { describe, expect, it } from "vitest";
import type { Row } from "@dashboard/chart-engine";
import { addDays } from "../todos/helpers";
import { analyzeSocialDaily, analyzeVideos, computeSourceInsights, headlines, windowDaysForTest } from "./index";
import { median, pearson, robustZ, weekdayOf, weekStart } from "./stats";
import { durationBucket, ngramsOf } from "./video";
import { dailyRows, sctx, TODAY, vctx, videoRows } from "./fixtures";
import type { Insight, InsightReport } from "./types";

const kinds = (r: InsightReport) => r.insights.map((i) => i.kind);
const find = (r: InsightReport, kind: string) => r.insights.find((i) => i.kind === kind);

describe("stats", () => {
  it("median, pearson, robustZ, weekdayOf, weekStart", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 10])).toBe(2.5);
    expect(median([])).toBe(0);
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 6);
    expect(pearson([1, 2, 3], [5, 5, 5])).toBeNull();
    expect(robustZ(100, [10, 11, 9, 10, 12, 10])).toBeGreaterThan(3.5);
    expect(robustZ(5, [5, 5, 5, 5])).toBeNull();
    expect(weekdayOf("2026-12-01")).toBe(1); // Thứ Ba
    expect(weekdayOf("2026-11-29")).toBe(6); // Chủ nhật
    expect(weekStart("2026-12-03")).toBe("2026-11-30");
  });
});

describe("video helpers", () => {
  it("chia nhóm độ dài", () => {
    expect([30, 60, 61, 240, 241, 700, 1500].map(durationBucket)).toEqual(["short", "short", "1_4", "1_4", "4_10", "10_20", "20_plus"]);
  });
  it("tách cụm từ: bỏ từ nối, số thuần và từ quá ngắn", () => {
    const g = ngramsOf("Review iPhone 15 và hướng dẫn cài đặt");
    expect(g.has("review")).toBe(true);
    expect(g.has("review iphone")).toBe(true);
    expect(g.has("hướng dẫn")).toBe(true);
    expect(g.has("15")).toBe(false);
    expect(g.has("và")).toBe(false);
    expect(g.has("iphone 15")).toBe(false);
  });
});

describe("analyzeVideos", () => {
  const r = analyzeVideos(vctx(videoRows()));
  it("tìm ra quy luật đã cài: chủ đề review và độ dài 10–20 phút", () => {
    const topic = r.insights.filter((i) => i.kind === "yt_topic");
    expect(topic.some((t) => t.subject === "review" && (t.params.ratio as number) >= 2)).toBe(true);
    const dur = find(r, "yt_duration");
    expect(dur?.params.bucket).toBe("10_20");
    expect(dur?.params.ratio as number).toBeGreaterThanOrEqual(1.3);
  });
  it("thẻ số liệu và biểu đồ có mặt, mọi nhận định có điểm 0–100 và id duy nhất", () => {
    expect(r.tiles.map((t) => t.key)).toEqual(expect.arrayContaining(["yt_videos", "yt_total_views", "yt_median_views"]));
    expect(r.blocks.map((b) => (b.type === "hbars" || b.type === "bars" || b.type === "videos" ? b.key : b.type))).toEqual(expect.arrayContaining(["recent_videos", "top", "duration"]));
    const ids = r.insights.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of r.insights) expect(i.score).toBeGreaterThanOrEqual(0), expect(i.score).toBeLessThanOrEqual(100);
  });
  it("ít video thì không đưa nhận định so sánh, chỉ ghi chú thiếu dữ liệu", () => {
    const few = analyzeVideos(vctx(videoRows(6)));
    expect(few.insights).toEqual([]);
    expect(few.notes[0]?.kind).toBe("few_videos");
    expect(few.tiles.find((t) => t.key === "yt_videos")?.value).toBe(6);
  });
  it("kênh không có dòng hợp lệ trả báo cáo trống, không ném lỗi", () => {
    const empty = analyzeVideos(vctx([{ T: "x", D: "không phải ngày", V: 5 }]));
    expect(empty.tiles).toEqual([]);
    expect(empty.insights).toEqual([]);
  });
  it("video quá mới (chưa đủ ngày) không bị đem so với video cũ", () => {
    const rows = videoRows(30);
    // 5 video đăng cách đây 2 ngày với rất ít lượt xem: không được làm xu hướng "giảm".
    for (let i = 0; i < 5; i++) rows.push({ T: `Mới ${i}`, D: addDays(TODAY, -2), V: 10, L: 1, C: 0, S: 420 });
    const x = analyzeVideos(vctx(rows));
    expect(find(x, "yt_trend")?.tone).not.toBe("warn");
    expect(find(x, "yt_weak")).toBeUndefined();
  });
  it("xu hướng giảm khi video gần đây kém hẳn video trước đó", () => {
    const rows: Row[] = [];
    for (let i = 0; i < 20; i++) rows.push({ T: `V${i}`, D: addDays(TODAY, -30 - i * 7), V: i < 5 ? 1000 : 6000, L: 10, C: 1, S: 420 });
    const x = analyzeVideos(vctx(rows));
    const t = find(x, "yt_trend");
    expect(t?.tone).toBe("warn");
    expect(t?.params.ratio as number).toBeLessThan(0.75);
  });
  it("nhận ra video trúng và kênh phụ thuộc vài video", () => {
    const rows: Row[] = [];
    for (let i = 0; i < 20; i++) rows.push({ T: `V${i}`, D: addDays(TODAY, -30 - i * 7), V: i === 3 ? 400_000 : i === 9 ? 300_000 : 1000, L: 10, C: 1, S: 420 });
    const x = analyzeVideos(vctx(rows));
    expect(find(x, "yt_hit")?.subject).toBe("V3");
    expect(find(x, "yt_concentration")?.params.share as number).toBeGreaterThan(0.9);
  });
  it("khoảng nghỉ dài bất thường và nhịp đăng giảm", () => {
    const rows: Row[] = [];
    // 8 video đều đặn 4 ngày/lần cách đây 100–130 ngày, rồi nghỉ, chỉ 1 video 20 ngày trước.
    for (let i = 0; i < 8; i++) rows.push({ T: `A${i}`, D: addDays(TODAY, -130 + i * 4), V: 2000, L: 10, C: 1, S: 420 });
    rows.push({ T: "B", D: addDays(TODAY, -20), V: 2000, L: 10, C: 1, S: 420 });
    const x = analyzeVideos(vctx(rows));
    expect(find(x, "yt_gap")?.params.gap as number).toBeGreaterThanOrEqual(60);
  });
});

describe("analyzeSocialDaily", () => {
  const r = analyzeSocialDaily(sctx(dailyRows()));
  it("kỳ so sánh dài theo độ dài dữ liệu", () => {
    expect(windowDaysForTest(90)).toBe(28);
    expect(windowDaysForTest(30)).toBe(14);
    expect(windowDaysForTest(15)).toBe(7);
    expect(r.tiles.find((t) => t.key === "so_reach")?.days).toBe(28);
    expect(r.tiles.find((t) => t.key === "so_reach")?.prev).not.toBeNull();
  });
  it("nhận ra xu hướng tăng, nền tảng tương tác tốt hơn và ngày trong tuần tốt nhất", () => {
    const trend = r.insights.filter((i) => i.kind === "so_trend");
    expect(trend.length).toBeGreaterThan(0);
    expect(trend.every((t) => t.params.dir === "up")).toBe(true);
    const cmp = find(r, "so_compare");
    expect(cmp?.params.best).toBe("TikTok");
    expect(cmp?.params.worst).toBe("Facebook");
    expect(find(r, "so_weekday")?.params.weekday).toBe(4);
  });
  it("tìm ngày tăng vọt và nêu nền tảng đóng góp nhiều nhất", () => {
    const s = find(r, "so_spike");
    expect(s?.params.date).toBe("2026-11-10");
    expect(s?.params.platform).toBe("Facebook");
  });
  it("tiếp cận mỗi bài: nền tảng đăng ít bài mà tiếp cận cao được nêu", () => {
    const x = find(r, "so_reach_per_post");
    expect(x).toBeDefined();
    expect(x?.params.ratio as number).toBeGreaterThanOrEqual(2);
  });
  it("dữ liệu ngắn: có ghi chú, không có nhận định so kỳ", () => {
    const short = analyzeSocialDaily(sctx(dailyRows(10)));
    expect(short.notes.some((n) => n.kind === "short_data")).toBe(true);
    expect(kinds(short)).not.toContain("so_trend");
    expect(kinds(short)).not.toContain("so_weekday");
  });
  it("thiếu cột số bài: ghi chú và không có nhận định về nhịp đăng", () => {
    const rows = dailyRows();
    const c = sctx(rows);
    delete c.col.bai_viet;
    const x = analyzeSocialDaily(c);
    expect(x.notes.some((n) => n.kind === "no_posts")).toBe(true);
    expect(kinds(x)).not.toContain("so_posting");
    expect(kinds(x)).not.toContain("so_reach_per_post");
  });
  it("mất người theo dõi được nêu là cảnh báo", () => {
    const rows = dailyRows().map((x) => (x.P === "TikTok" ? { ...x, F: -10 } : x));
    const g = analyzeSocialDaily(sctx(rows)).insights.find((i) => i.kind === "so_growth" && i.subject === "TikTok");
    expect(g?.tone).toBe("warn");
    expect(g?.params.net as number).toBeLessThan(0);
  });
  it("tiếp cận giảm mạnh là xu hướng xấu, không bị xem là tốt", () => {
    const rows = dailyRows().map((x) => {
      const days = (Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${x.N as string}T00:00:00Z`)) / 86_400_000;
      return days < 28 ? { ...x, R: Math.round((x.R as number) * 0.4) } : x;
    });
    const t = analyzeSocialDaily(sctx(rows)).insights.find((i) => i.kind === "so_trend" && i.subject === "Facebook");
    expect(t?.params.dir).toBe("down");
    expect(t?.tone).toBe("warn");
  });
});

describe("computeSourceInsights / headlines", () => {
  it("không có cột ngày hợp lệ thì trả null", () => {
    expect(computeSourceInsights("youtube", [{ D: "x" }], { ngay_dang: "D" }, TODAY)).toBeNull();
    expect(computeSourceInsights("khong-co", [], {}, TODAY)).toBeNull();
  });
  it("danh sách video lấy hôm nay làm mốc, theo ngày lấy ngày mới nhất trong dữ liệu", () => {
    const v = computeSourceInsights("youtube", videoRows(), { tieu_de: "T", ngay_dang: "D", luot_xem: "V", luot_thich: "L", binh_luan: "C", thoi_luong: "S" }, TODAY);
    expect(v?.profile).toBe("youtube");
    const s = computeSourceInsights("social", dailyRows(), { ngay: "N", nen_tang: "P", tiep_can: "R", tuong_tac: "E" }, TODAY);
    expect(s?.asOf).toBe(TODAY);
  });
  it("điểm chính ưu tiên đa dạng chủ đề rồi mới lấp theo điểm", () => {
    const mk = (id: string, theme: Insight["theme"], score: number): Insight => ({ id, kind: "yt_trend", theme, tone: "info", score, params: {} });
    const h = headlines([mk("a", "trend", 90), mk("b", "trend", 88), mk("c", "content", 70), mk("d", "timing", 60)], 3);
    expect(h.map((i) => i.id)).toEqual(["a", "c", "d"]);
    expect(headlines([mk("a", "trend", 90), mk("b", "trend", 88)], 3).map((i) => i.id)).toEqual(["a", "b"]);
  });
});
