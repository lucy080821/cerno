import { describe, expect, it } from "vitest";
import { translateToEnglish } from "@/lib/i18n";
import { analyzeSocialDaily, analyzeVideos, type Insight, type InsightKind, type InsightReport } from "@/lib/verticals/insights";
import { dailyRows, sctx, vctx, videoRows } from "@/lib/verticals/insights/fixtures";
import { addDays } from "@/lib/verticals/todos/helpers";
import { insightText, noteText, THEME_ORDER, THEME_TITLE, TILE_LABEL, tileView } from "./insight-text";

const ALL_KINDS: InsightKind[] = ["yt_trend", "yt_hit", "yt_concentration", "yt_duration", "yt_weekday", "yt_cadence", "yt_gap", "yt_engaged", "yt_low_engagement", "yt_subs", "yt_title", "yt_topic", "yt_weak", "so_trend", "so_growth", "so_compare", "so_reach_per_post", "so_weekday", "so_posting", "so_spike"];

/** Thêm các tình huống mà dữ liệu mẫu không tạo ra (xu hướng giảm, nhịp đăng tăng, mất người theo dõi...). */
function extraReports(): InsightReport[] {
  const out: InsightReport[] = [];
  const down: Record<string, string | number>[] = [];
  for (let i = 0; i < 20; i++) down.push({ T: `V${i}`, D: addDays("2026-12-01", -30 - i * 7), V: i < 5 ? 1000 : 6000, L: 10, C: 1, S: 420 });
  out.push(analyzeVideos(vctx(down)));
  const lossy = dailyRows().map((x) => (x.P === "TikTok" ? { ...x, F: -10 } : x));
  out.push(analyzeSocialDaily(sctx(lossy)));
  const drop = dailyRows().map((x) => {
    const days = (Date.parse("2026-12-01T00:00:00Z") - Date.parse(`${x.N as string}T00:00:00Z`)) / 86_400_000;
    return days < 28 ? { ...x, R: Math.round((x.R as number) * 0.4) } : x;
  });
  out.push(analyzeSocialDaily(sctx(drop)));
  return out;
}

function collect(): Insight[] {
  const reports = [analyzeVideos(vctx(videoRows())), analyzeSocialDaily(sctx(dailyRows())), ...extraReports()];
  return reports.flatMap((r) => r.insights);
}

describe("insightText", () => {
  const insights = collect();
  it("mọi nhận định ra chữ đầy đủ: không undefined/NaN, có tiêu đề, ý chi tiết và việc nên thử", () => {
    expect(insights.length).toBeGreaterThan(10);
    for (const i of insights) {
      const x = insightText(i);
      const all = [x.title, ...x.detail, x.tryIt];
      expect(x.title, i.id).not.toBe("");
      expect(x.detail.length, i.id).toBeGreaterThan(0);
      expect(x.tryIt, i.id).not.toBe("");
      for (const t of all) expect(t, `${i.id}: ${t}`).not.toMatch(/undefined|NaN|\[object|Infinity/);
    }
  });
  it("mọi câu đều dịch được sang tiếng Anh (kể cả khi ghép số liệu và tên video vào mẫu)", () => {
    const miss: string[] = [];
    for (const i of insights) {
      const x = insightText(i);
      for (const t of [x.title, ...x.detail, x.tryIt]) if (translateToEnglish(t) === null) miss.push(`${i.id}: ${t}`);
    }
    expect(miss).toEqual([]);
  });
  it("các loại nhận định đã bao phủ: mỗi loại trong danh sách đều có nhánh chữ (kiểm bằng nhận định giả)", () => {
    for (const kind of ALL_KINDS) {
      const i: Insight = { id: kind, kind, theme: "trend", tone: "info", score: 50, subject: "X", params: { dir: "up", ratio: 1.8, bucket: "10_20", feature: "number", weekday: 4, topPostWeekday: 1, net: 5, r: 0.7, date: "2026-11-10", from: "2026-10-01", to: "2026-11-10", platform: "FB", best: "A", worst: "B" } };
      const x = insightText(i);
      expect(x.title, kind).toBeTruthy();
    }
  });
  it("chủ đề, thẻ số liệu và ghi chú đều có chữ và đều dịch được", () => {
    for (const t of THEME_ORDER) expect(translateToEnglish(THEME_TITLE[t]), t).not.toBeNull();
    for (const label of Object.values(TILE_LABEL)) expect(translateToEnglish(label), label).not.toBeNull();
    const notes = [noteText({ kind: "few_videos", params: { videos: 6, mature: 4, need: 8 } }), noteText({ kind: "short_data", params: { days: 9, need: 14 } }), noteText({ kind: "no_posts", params: {} })];
    for (const n of notes) expect(translateToEnglish(n), n).not.toBeNull();
  });
});

describe("tileView", () => {
  it("tăng/giảm so kỳ trước, tỷ lệ tính theo điểm %, kỳ trước bằng 0 không chia cho 0", () => {
    expect(tileView({ key: "so_reach", value: 120, prev: 100, days: 28 })).toMatchObject({ tone: "pos", parts: ["28 ngày qua", "+20% so với kỳ trước"] });
    expect(tileView({ key: "so_reach", value: 80, prev: 100, days: 28 }).tone).toBe("neg");
    const er = tileView({ key: "so_er", value: 0.05, prev: 0.04, days: 28, ratio: true });
    expect(er.value).toBe("5%");
    expect(er.parts[1]).toBe("+1 điểm % so với kỳ trước");
    const zero = tileView({ key: "so_followers", value: 5, prev: 0, days: 14 });
    expect(zero.parts[1]).toBe("Kỳ trước 0");
    expect(tileView({ key: "yt_videos", value: 40 })).toEqual({ value: "40", parts: [] });
    expect(tileView({ key: "so_reach", value: null, prev: 5 }).value).toBe("—");
  });
});
