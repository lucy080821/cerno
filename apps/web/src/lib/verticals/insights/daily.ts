import { addDays, daysBetween, dayOf, num, str, windowEnding, inWin, type Win } from "../todos/helpers";
import { MIN_REACH } from "../todos/social";
import type { Ctx } from "../todos/types";
import { groupBy, mean, median, pearson, r1, r2, robustZ, sum, weekStart, weekdayOf } from "./stats";
import type { Insight, InsightReport, PlatformRow, Tile } from "./types";

interface Rec {
  date: string;
  plat: string;
  reach: number;
  views: number;
  eng: number;
  fol: number;
  posts: number;
}

/** Số ngày mỗi kỳ so sánh: dữ liệu càng dài thì kỳ càng dài (ít nhiễu hơn). */
export function windowDays(span: number): number {
  return span >= 56 ? 28 : span >= 28 ? 14 : 7;
}

const emptyRow = (platform: string): PlatformRow => ({ platform, reach: 0, prevReach: 0, views: 0, engagement: 0, prevEngagement: 0, followers: 0, prevFollowers: 0, posts: 0, prevPosts: 0 });

/**
 * Phân tích số liệu mạng xã hội theo ngày và nền tảng (một dòng một ngày một nền tảng). So kỳ gần nhất với kỳ liền trước (cùng độ dài),
 * tính lùi từ ngày mới nhất trong dữ liệu. Chỉ nêu nhận định khi đủ dữ liệu; thiếu thì ghi vào `notes` thay vì đoán.
 */
export function analyzeSocialDaily(ctx: Ctx): InsightReport {
  const { col, rows, dataMax } = ctx;
  const recs: Rec[] = [];
  for (const r of rows) {
    const date = dayOf(r[col.ngay!]);
    const plat = str(r[col.nen_tang!]);
    if (!date || !plat) continue;
    recs.push({
      date,
      plat,
      reach: col.tiep_can ? (num(r[col.tiep_can]) ?? 0) : 0,
      views: col.luot_xem ? (num(r[col.luot_xem]) ?? 0) : 0,
      eng: col.tuong_tac ? (num(r[col.tuong_tac]) ?? 0) : 0,
      fol: col.nguoi_theo_doi_moi ? (num(r[col.nguoi_theo_doi_moi]) ?? 0) : 0,
      posts: col.bai_viet ? (num(r[col.bai_viet]) ?? 0) : 0,
    });
  }
  const report: InsightReport = { profile: "social", asOf: dataMax, tiles: [], insights: [], blocks: [], notes: [] };
  if (recs.length === 0) return report;
  const dataMin = recs.reduce((m, r) => (r.date < m ? r.date : m), recs[0]!.date);
  const span = daysBetween(dataMin, dataMax) + 1;
  const W = windowDays(span);
  const cur: Win = windowEnding(dataMax, W);
  const prev: Win = windowEnding(addDays(dataMax, -W), W);
  const hasPrev = span >= W * 2;
  if (span < 14) report.notes.push({ kind: "short_data", params: { days: span, need: 14 } });
  if (!col.bai_viet) report.notes.push({ kind: "no_posts", params: {} });

  // ----- Gộp theo nền tảng cho hai kỳ -----
  const byPlat = new Map<string, PlatformRow>();
  for (const r of recs) {
    const inCur = inWin(r.date, cur);
    const inPrev = hasPrev && inWin(r.date, prev);
    if (!inCur && !inPrev) continue;
    const row = byPlat.get(r.plat) ?? byPlat.set(r.plat, emptyRow(r.plat)).get(r.plat)!;
    if (inCur) {
      row.reach += r.reach;
      row.views += r.views;
      row.engagement += r.eng;
      row.followers += r.fol;
      row.posts += r.posts;
    } else {
      row.prevReach += r.reach;
      row.prevEngagement += r.eng;
      row.prevFollowers += r.fol;
      row.prevPosts += r.posts;
    }
  }
  const platforms = [...byPlat.values()].sort((a, b) => b.reach - a.reach);
  const tot = (f: (p: PlatformRow) => number) => sum(platforms.map(f));
  const T = { reach: tot((p) => p.reach), prevReach: tot((p) => p.prevReach), eng: tot((p) => p.engagement), prevEng: tot((p) => p.prevEngagement), fol: tot((p) => p.followers), prevFol: tot((p) => p.prevFollowers), posts: tot((p) => p.posts), prevPosts: tot((p) => p.prevPosts) };

  const tiles: Tile[] = [];
  if (col.tiep_can) tiles.push({ key: "so_reach", value: T.reach, prev: hasPrev ? T.prevReach : null, days: W });
  if (col.tuong_tac) tiles.push({ key: "so_engagement", value: T.eng, prev: hasPrev ? T.prevEng : null, days: W });
  if (col.tiep_can && col.tuong_tac && T.reach > 0) tiles.push({ key: "so_er", value: T.eng / T.reach, prev: hasPrev && T.prevReach > 0 ? T.prevEng / T.prevReach : null, days: W, ratio: true });
  if (col.nguoi_theo_doi_moi) tiles.push({ key: "so_followers", value: T.fol, prev: hasPrev ? T.prevFol : null, days: W });
  if (col.bai_viet) tiles.push({ key: "so_posts", value: T.posts, prev: hasPrev ? T.prevPosts : null, days: W });
  report.tiles = tiles;
  report.blocks.push({ type: "platforms", rows: platforms, days: W });

  const out: Insight[] = [];
  const push = (i: Insight) => out.push(i);
  const er = (eng: number, reach: number) => (reach > 0 ? eng / reach : 0);

  // ----- Xu hướng từng nền tảng -----
  if (hasPrev && col.tiep_can) {
    const eligible = platforms.filter((p) => p.reach >= MIN_REACH && p.prevReach >= MIN_REACH).slice(0, 3);
    for (const p of eligible) {
      const pct = p.reach / p.prevReach - 1;
      const e = er(p.engagement, p.reach);
      const pe = er(p.prevEngagement, p.prevReach);
      const erRel = col.tuong_tac && pe > 0 ? e / pe - 1 : 0;
      const dir = pct >= 0.15 ? "up" : pct <= -0.15 ? "down" : erRel <= -0.15 ? "er_down" : erRel >= 0.15 ? "er_up" : eligible.length === 1 ? "steady" : null;
      if (!dir) continue;
      const tone = dir === "up" || dir === "er_up" ? "good" : dir === "steady" ? "info" : "warn";
      const dev = Math.max(Math.abs(pct), Math.abs(erRel));
      push({ id: `so_trend:${p.platform.toLowerCase()}`, kind: "so_trend", theme: "trend", tone, score: Math.min(100, 74 + dev * 40), subject: p.platform, params: { dir, days: W, reach: Math.round(p.reach), prevReach: Math.round(p.prevReach), pct: r2(pct), er: Math.round(e * 10000) / 10000, prevEr: Math.round(pe * 10000) / 10000 } });
    }
  }

  // ----- Người theo dõi -----
  if (col.nguoi_theo_doi_moi) {
    for (const p of [...platforms].sort((a, b) => Math.abs(b.followers) - Math.abs(a.followers)).slice(0, 2)) {
      if (p.followers === 0) continue;
      const params: Insight["params"] = { days: W, net: Math.round(p.followers), perWeek: r1((p.followers / W) * 7) };
      if (hasPrev) params.prevNet = Math.round(p.prevFollowers);
      if (p.posts > 0) params.perPost = r1(p.followers / p.posts);
      push({ id: `so_growth:${p.platform.toLowerCase()}`, kind: "so_growth", theme: "trend", tone: p.followers > 0 ? "good" : "warn", score: p.followers > 0 ? 62 : 76, subject: p.platform, params });
    }
  }

  // ----- So sánh nền tảng -----
  const solid = platforms.filter((p) => p.reach >= MIN_REACH);
  if (col.tiep_can && col.tuong_tac && solid.length >= 2) {
    const ranked = [...solid].sort((a, b) => er(b.engagement, b.reach) - er(a.engagement, a.reach));
    const best = ranked[0]!;
    const worst = ranked[ranked.length - 1]!;
    const ratio = er(worst.engagement, worst.reach) > 0 ? er(best.engagement, best.reach) / er(worst.engagement, worst.reach) : 0;
    if (ratio >= 1.5) push({ id: "so_compare", kind: "so_compare", theme: "platform", tone: "info", score: 58 + Math.min(10, (ratio - 1.5) * 8), params: { best: best.platform, bestEr: Math.round(er(best.engagement, best.reach) * 10000) / 10000, worst: worst.platform, worstEr: Math.round(er(worst.engagement, worst.reach) * 10000) / 10000, ratio: r2(ratio), days: W } });
  }
  if (col.tiep_can && col.bai_viet) {
    const withPosts = platforms.filter((p) => p.posts >= 4 && p.reach > 0);
    if (withPosts.length >= 2) {
      const rpp = (p: PlatformRow) => p.reach / p.posts;
      const ranked = [...withPosts].sort((a, b) => rpp(b) - rpp(a));
      const best = ranked[0]!;
      const worst = ranked[ranked.length - 1]!;
      const ratio = rpp(best) / rpp(worst);
      if (ratio >= 2) push({ id: "so_reach_per_post", kind: "so_reach_per_post", theme: "platform", tone: "info", score: 62 + Math.min(12, (ratio - 2) * 4), params: { best: best.platform, bestRpp: Math.round(rpp(best)), worst: worst.platform, worstRpp: Math.round(rpp(worst)), ratio: r1(ratio), worstPostShare: r2(worst.posts / T.posts), days: W } });
    }
  }

  // ----- Ngày trong tuần (cần ≥ 8 tuần dữ liệu) -----
  const daily = new Map<string, number>();
  for (const r of recs) daily.set(r.date, (daily.get(r.date) ?? 0) + r.reach);
  if (col.tiep_can && span >= 56) {
    const byDay = groupBy([...daily.entries()], ([d]) => weekdayOf(d));
    // Dùng trung vị theo từng thứ để một ngày tăng vọt (bài viral) không kéo cả thứ đó lên.
    const avgs = [...byDay.entries()].filter(([, xs]) => xs.length >= 6).map(([d, xs]) => ({ d, avg: median(xs.map((x) => x[1])), n: xs.length }));
    if (avgs.length === 7) {
      const best = [...avgs].sort((a, b) => b.avg - a.avg)[0]!;
      const restAvg = mean(avgs.filter((a) => a.d !== best.d).map((a) => a.avg));
      const ratio = restAvg > 0 ? best.avg / restAvg : 0;
      const postsByDay = col.bai_viet ? [...groupBy(recs.filter((r) => r.posts > 0), (r) => weekdayOf(r.date)).entries()].map(([d, xs]) => ({ d, posts: sum(xs.map((x) => x.posts)) })).sort((a, b) => b.posts - a.posts) : [];
      report.blocks.push({ type: "hbars", key: "weekday_reach", baseline: Math.round(mean(avgs.map((a) => a.avg))), rows: avgs.sort((a, b) => a.d - b.d).map((a) => ({ key: String(a.d), value: Math.round(a.avg), n: a.n, best: a.d === best.d && ratio >= 1.2 })) });
      if (ratio >= 1.2) {
        const params: Insight["params"] = { weekday: best.d, median: Math.round(best.avg), restMedian: Math.round(restAvg), ratio: r2(ratio) };
        if (postsByDay[0]) params.topPostWeekday = postsByDay[0].d;
        push({ id: "so_weekday", kind: "so_weekday", theme: "timing", tone: "info", score: 54 + Math.min(12, (ratio - 1.2) * 20), params });
      }
    }
  }

  // ----- Số bài mỗi tuần và tiếp cận (tuần trọn vẹn) -----
  const weekReach = new Map<string, { reach: number; posts: number; days: Set<string> }>();
  for (const r of recs) {
    const w = weekStart(r.date);
    const cell = weekReach.get(w) ?? weekReach.set(w, { reach: 0, posts: 0, days: new Set() }).get(w)!;
    cell.reach += r.reach;
    cell.posts += r.posts;
    cell.days.add(r.date);
  }
  const fullWeeks = [...weekReach.entries()].filter(([w]) => w >= dataMin && addDays(w, 6) <= dataMax).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (col.tiep_can && col.bai_viet && fullWeeks.length >= 8 && sum(fullWeeks.map(([, c]) => c.posts)) > 0) {
    const xs = fullWeeks.map(([, c]) => c.posts);
    const ys = fullWeeks.map(([, c]) => c.reach);
    const r = pearson(xs, ys);
    if (r !== null && (r >= 0.5 || Math.abs(r) <= 0.2)) {
      const med = median(xs);
      const hi = fullWeeks.filter(([, c]) => c.posts > med).map(([, c]) => c.reach);
      const lo = fullWeeks.filter(([, c]) => c.posts <= med).map(([, c]) => c.reach);
      push({ id: "so_posting", kind: "so_posting", theme: "timing", tone: r >= 0.5 ? "good" : "info", score: r >= 0.5 ? 60 + Math.min(10, (r - 0.5) * 20) : 46, params: { r: r2(r), weeks: fullWeeks.length, highAvg: Math.round(mean(hi)), lowAvg: Math.round(mean(lo)), medianPosts: r1(med) } });
    }
  }
  if (col.tiep_can && fullWeeks.length >= 4) {
    report.blocks.push({ type: "line", key: "weekly_reach", points: fullWeeks.slice(-12).map(([w, c]) => ({ label: `${w.slice(8, 10)}/${w.slice(5, 7)}`, value: c.reach })) });
  }

  // ----- Ngày tiếp cận tăng vọt (90 ngày gần nhất) -----
  if (col.tiep_can && daily.size >= 21) {
    const all = [...daily.values()];
    const med = median(all);
    const since = addDays(dataMax, -89);
    const spikes = [...daily.entries()]
      .filter(([d, v]) => d >= since && med > 0 && v >= med * 2 && (robustZ(v, all) ?? 0) >= 3.5)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2);
    for (const [d, v] of spikes) {
      const top = recs.filter((r) => r.date === d).sort((a, b) => b.reach - a.reach)[0];
      push({ id: `so_spike:${d}`, kind: "so_spike", theme: "content", tone: "good", score: 64 + Math.min(12, (v / med - 2) * 3), subject: d, params: { date: d, reach: Math.round(v), normal: Math.round(med), ratio: r1(v / med), platform: top?.plat ?? "" } });
    }
  }

  report.insights = out.sort((a, b) => b.score - a.score);
  return report;
}
