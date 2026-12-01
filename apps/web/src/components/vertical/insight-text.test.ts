import { describe, expect, it } from "vitest";
import { translateToEnglish } from "@/lib/i18n";
import { analyzeAds, analyzeSeo, analyzeSocialDaily, analyzeVideos, analyzeWeb, type Insight, type InsightKind, type InsightReport } from "@/lib/verticals/insights";
import { adCtx, adRows, dailyRows, qctx, sctx, seoRows, vctx, videoRows, wctx, webRows } from "@/lib/verticals/insights/fixtures";
import { addDays } from "@/lib/verticals/todos/helpers";
import { insightText, noteText, THEME_ORDER, THEME_TITLE, TILE_LABEL, tileView } from "./insight-text";

const ALL_KINDS: InsightKind[] = ["yt_trend", "yt_hit", "yt_concentration", "yt_duration", "yt_weekday", "yt_cadence", "yt_gap", "yt_engaged", "yt_low_engagement", "yt_subs", "yt_title", "yt_topic", "yt_weak", "so_trend", "so_growth", "so_compare", "so_reach_per_post", "so_weekday", "so_posting", "so_spike", "ad_waste", "ad_reallocate", "ad_platform", "ad_trend", "ad_fatigue", "ad_weekday", "web_trend", "web_source_best", "web_source_weak", "web_page_leak", "web_page_best", "web_weekday", "seo_trend", "seo_quickwins", "seo_ctr_gap", "seo_decline", "seo_concentration"];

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
  // Quảng cáo: chi tăng mà hiệu quả giảm; hiệu quả tăng; không có doanh thu (so theo CPA).
  const shift = (rows: ReturnType<typeof adRows>, spendK: number, revK: number) =>
    rows.map((x) => ((Date.parse("2026-12-01T00:00:00Z") - Date.parse(`${x.N as string}T00:00:00Z`)) / 86_400_000 < 28 ? { ...x, S: Math.round((x.S as number) * spendK), R: Math.round((x.R as number) * revK) } : x));
  out.push(analyzeAds(adCtx(shift(adRows(), 1.5, 0.8))));
  out.push(analyzeAds(adCtx(shift(adRows(), 1, 1.4))));
  const noRev = adCtx(shift(adRows(), 1.5, 1));
  delete noRev.col.doanh_thu_qc;
  out.push(analyzeAds(noRev));
  // Website: giảm truy cập; tăng truy cập; chuyển đổi giảm; có doanh thu.
  const web = (k: number, convK: number) => webRows().map((x) => ((Date.parse("2026-12-01T00:00:00Z") - Date.parse(`${x.N as string}T00:00:00Z`)) / 86_400_000 < 28 ? { ...x, T: Math.round((x.T as number) * k), V: Math.round((x.V as number) * convK) } : x));
  out.push(analyzeWeb(wctx(web(0.5, 0.5))));
  out.push(analyzeWeb(wctx(web(1.5, 1.5))));
  out.push(analyzeWeb(wctx(web(1, 0.3))));
  const rev = wctx(webRows().map((x) => ({ ...x, M: (x.V as number) * 500_000 })));
  rev.col.doanh_thu = "M";
  out.push(analyzeWeb(rev));
  // SEO: tăng lượt nhấp; giảm do lượt hiển thị; giảm cả hai; phụ thuộc vài từ khoá.
  const seo = (impK: number, ctrK: number) => seoRows().map((x) => ((Date.parse("2026-12-01T00:00:00Z") - Date.parse(`${x.N as string}T00:00:00Z`)) / 86_400_000 < 28 ? { ...x, I: Math.round((x.I as number) * impK), K: Math.round((x.K as number) * impK * ctrK) } : x));
  out.push(analyzeSeo(qctx(seo(1.6, 1))));
  out.push(analyzeSeo(qctx(seo(0.5, 1))));
  out.push(analyzeSeo(qctx(seo(0.5, 0.5))));
  out.push(analyzeSeo(qctx(seo(1, 0.5))));
  const few = seoRows().filter((x) => /giày/.test(x.Q as string)).map((x) => ({ ...x, K: (x.K as number) * 3 }));
  const concentrated = seoRows().map((x) => (/giày/.test(x.Q as string) ? { ...x, K: (x.K as number) * 5 } : x));
  void few;
  out.push(analyzeSeo(qctx(concentrated)));
  return out;
}

function collect(): Insight[] {
  const reports = [analyzeVideos(vctx(videoRows())), analyzeSocialDaily(sctx(dailyRows())), analyzeAds(adCtx(adRows())), analyzeWeb(wctx(webRows())), analyzeSeo(qctx(seoRows())), ...extraReports()];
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
  it("mọi loại nhận định mới xuất hiện ở ít nhất một báo cáo thử", () => {
    const seen = new Set(insights.map((i) => i.kind));
    const missing = ALL_KINDS.filter((k) => /^(ad|web|seo)_/.test(k) && !seen.has(k));
    expect(missing).toEqual([]);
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
    const notes = [...(["no_revenue", "no_conversions", "no_position"] as const).map((kind) => noteText({ kind, params: {} })), noteText({ kind: "few_videos", params: { videos: 6, mature: 4, need: 8 } }), noteText({ kind: "short_data", params: { days: 9, need: 14 } }), noteText({ kind: "no_posts", params: {} })];
    for (const n of notes) expect(translateToEnglish(n), n).not.toBeNull();
  });
});

describe("tileView: thẻ mới", () => {
  it("tiền, bội số, vị trí; chỉ số nhỏ đi là tốt thì đảo màu", () => {
    expect(tileView({ key: "ad_spend", value: 29_250_000, prev: 30_000_000, days: 28 }).value).toBe("29,3 triệu đồng");
    expect(tileView({ key: "ad_roas", value: 2.17, prev: 2.5, days: 28, multiple: true }).value).toBe("2,17×");
    expect(tileView({ key: "ad_cpa", value: 90_000, prev: 80_000, days: 28, lowerIsBetter: true }).tone).toBe("neg");
    expect(tileView({ key: "ad_cpa", value: 70_000, prev: 80_000, days: 28, lowerIsBetter: true }).tone).toBe("pos");
    const pos = tileView({ key: "seo_position", value: 7.3, prev: 8.1, days: 28, decimal: true, lowerIsBetter: true });
    expect(pos.value).toBe("7,3");
    expect(pos.tone).toBe("pos");
    expect(tileView({ key: "web_bounce", value: 0.5, prev: 0.45, days: 28, ratio: true, lowerIsBetter: true }).tone).toBe("neg");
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
