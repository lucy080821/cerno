import { MIN_SESSIONS } from "../todos/digital";
import { addDays, daysBetween, dayOf, inWin, num, str, windowEnding, type Win } from "../todos/helpers";
import type { Ctx } from "../todos/types";
import { windowDays } from "./daily";
import { groupBy, mean, median, r1, r2, sum, weekStart, weekdayOf } from "./stats";
import type { Insight, InsightReport, PageRow, QueryRow, SourceRow, Tile } from "./types";

/** Kỳ so sánh (gần nhất và liền trước) tính lùi từ ngày mới nhất; `hasPrev` = dữ liệu đủ dài cho cả hai. */
function periods(dates: string[], dataMax: string) {
  const dataMin = dates.reduce((m, d) => (d < m ? d : m), dates[0]!);
  const span = daysBetween(dataMin, dataMax) + 1;
  const W = windowDays(span);
  const cur: Win = windowEnding(dataMax, W);
  const prev: Win = windowEnding(addDays(dataMax, -W), W);
  return { dataMin, span, W, cur, prev, hasPrev: span >= W * 2 };
}

const HAIRCUT = 0.5;

// ===================================================================================================================
// Website (GA4)
// ===================================================================================================================
interface WRec {
  date: string;
  src: string;
  page: string;
  sessions: number;
  conv: number;
  rev: number;
  /** Tổng (lượt truy cập × tỷ lệ thoát %) để gộp có trọng số. */
  bw: number;
  hasBounce: boolean;
}

const bounceOf = (sessions: number, bw: number): number | null => (sessions > 0 ? bw / sessions / 100 : null);

export function analyzeWeb(ctx: Ctx): InsightReport {
  const { col, rows, dataMax } = ctx;
  const recs: WRec[] = [];
  for (const r of rows) {
    const date = dayOf(r[col.ngay!]);
    const sessions = num(r[col.luot_truy_cap!]);
    if (!date || sessions === null) continue;
    const bounce = col.ty_le_thoat ? num(r[col.ty_le_thoat]) : null;
    recs.push({ date, src: col.nguon ? (str(r[col.nguon]) ?? "") : "", page: col.trang ? (str(r[col.trang]) ?? "") : "", sessions, conv: col.chuyen_doi ? (num(r[col.chuyen_doi]) ?? 0) : 0, rev: col.doanh_thu ? (num(r[col.doanh_thu]) ?? 0) : 0, bw: bounce === null ? 0 : sessions * bounce, hasBounce: bounce !== null });
  }
  const report: InsightReport = { profile: "web", asOf: dataMax, tiles: [], insights: [], blocks: [], notes: [] };
  if (recs.length === 0) return report;
  const hasConv = !!col.chuyen_doi;
  const hasRev = !!col.doanh_thu;
  if (!hasConv) report.notes.push({ kind: "no_conversions", params: {} });
  const { dataMin, span, W, cur, prev, hasPrev } = periods(recs.map((r) => r.date), dataMax);
  if (span < 14) report.notes.push({ kind: "short_data", params: { days: span, need: 14 } });

  const sum2 = (win: Win, pred: (r: WRec) => boolean = () => true) => {
    const t = { sessions: 0, conv: 0, rev: 0, bw: 0, bs: 0 };
    for (const r of recs) {
      if (!inWin(r.date, win) || !pred(r)) continue;
      t.sessions += r.sessions;
      t.conv += r.conv;
      t.rev += r.rev;
      if (r.hasBounce) {
        t.bw += r.bw;
        t.bs += r.sessions;
      }
    }
    return t;
  };
  const T = sum2(cur);
  const P = sum2(prev);
  const cr = (t: { sessions: number; conv: number }) => (t.sessions > 0 ? t.conv / t.sessions : null);
  const tiles: Tile[] = [{ key: "web_sessions", value: T.sessions, prev: hasPrev ? P.sessions : null, days: W }];
  if (hasConv) {
    tiles.push({ key: "web_conversions", value: T.conv, prev: hasPrev ? P.conv : null, days: W });
    tiles.push({ key: "web_cr", value: cr(T), prev: hasPrev ? cr(P) : null, days: W, ratio: true });
  }
  if (hasRev) tiles.push({ key: "web_revenue", value: T.rev, prev: hasPrev ? P.rev : null, days: W });
  if (col.ty_le_thoat && T.bs > 0) tiles.push({ key: "web_bounce", value: T.bw / T.bs / 100, prev: hasPrev && P.bs > 0 ? P.bw / P.bs / 100 : null, days: W, ratio: true, lowerIsBetter: true });
  report.tiles = tiles;

  const out: Insight[] = [];
  const push = (i: Insight) => out.push(i);
  const valueOf = (t: { sessions: number; conv: number; rev: number }) => (t.sessions > 0 ? (hasRev ? t.rev : t.conv) / t.sessions : 0);
  const valueType = hasRev ? "revenue" : "conv";

  // ----- Xu hướng: lượt truy cập và chuyển đổi so kỳ trước -----
  if (hasPrev && P.sessions >= MIN_SESSIONS && T.sessions > 0) {
    const pct = T.sessions / P.sessions - 1;
    const crCur = cr(T);
    const crPrev = cr(P);
    const crPct = hasConv && crCur !== null && crPrev !== null && crPrev > 0 ? crCur / crPrev - 1 : 0;
    const convPct = hasConv && P.conv >= 10 ? T.conv / P.conv - 1 : 0;
    const dir = pct >= 0.15 && crPct <= -0.15 ? "traffic_no_conv" : pct <= -0.15 ? "down" : convPct <= -0.25 ? "conv_down" : pct >= 0.15 ? "up" : null;
    if (dir) {
      const params: Insight["params"] = { dir, days: W, sessions: Math.round(T.sessions), prevSessions: Math.round(P.sessions), pct: r2(pct), conv: Math.round(T.conv), prevConv: Math.round(P.conv), convPct: r2(convPct), cr: Math.round((crCur ?? 0) * 10000) / 10000, prevCr: Math.round((crPrev ?? 0) * 10000) / 10000 };
      if (hasConv && crPrev && dir !== "up") params.lostConv = Math.max(0, Math.round(T.sessions * (crPrev - (crCur ?? 0))));
      push({ id: "web_trend", kind: "web_trend", theme: "trend", tone: dir === "up" ? "good" : "warn", score: Math.min(95, 76 + Math.max(Math.abs(pct), Math.abs(convPct)) * 40), params });
    }
  }

  // ----- Nguồn truy cập: đáng đầu tư và đang kém -----
  if (col.nguon && (hasConv || hasRev) && T.sessions > 0) {
    const bySrc = new Map<string, { sessions: number; conv: number; rev: number }>();
    for (const r of recs) {
      if (!inWin(r.date, cur) || !r.src) continue;
      const c = bySrc.get(r.src) ?? bySrc.set(r.src, { sessions: 0, conv: 0, rev: 0 }).get(r.src)!;
      c.sessions += r.sessions;
      c.conv += r.conv;
      c.rev += r.rev;
    }
    const prevBySrc = new Map<string, number>();
    for (const r of recs) if (hasPrev && inWin(r.date, prev) && r.src) prevBySrc.set(r.src, (prevBySrc.get(r.src) ?? 0) + r.sessions);
    const overall = valueOf(T);
    const list = [...bySrc.entries()].map(([name, c]) => ({ name, ...c, v: valueOf(c), share: c.sessions / T.sessions })).filter((x) => x.sessions >= Math.max(MIN_SESSIONS, T.sessions * 0.03)).sort((a, b) => b.sessions - a.sessions);
    report.blocks.push({ type: "sources", days: W, rows: list.slice(0, 8).map((x): SourceRow => ({ name: x.name, sessions: x.sessions, prevSessions: prevBySrc.get(x.name) ?? 0, conversions: hasConv ? x.conv : null, cr: hasConv ? x.conv / x.sessions : null, revenue: hasRev ? x.rev : null })) });
    if (overall > 0) {
      const best = list.filter((x) => (hasConv ? x.conv >= 5 : x.rev > 0) && x.v >= overall * 1.5 && x.share <= 0.35).sort((a, b) => b.v / overall - a.v / overall)[0];
      if (best) {
        const gain = best.sessions * 0.2 * best.v * HAIRCUT;
        push({ id: `web_source_best:${best.name.toLowerCase()}`, kind: "web_source_best", theme: "money", tone: "good", score: Math.min(90, 70 + (best.v / overall - 1.5) * 10), subject: best.name, params: { days: W, valueType, sessions: Math.round(best.sessions), share: r2(best.share), per100: r1(best.v * 100), overallPer100: r1(overall * 100), ratio: r1(best.v / overall), gain: Math.round(gain), haircut: HAIRCUT } });
      }
      const weak = list.filter((x) => x.share >= 0.15 && x.v <= overall * 0.5 && x.name !== best?.name).sort((a, b) => b.sessions * (overall - b.v) - a.sessions * (overall - a.v))[0];
      if (weak) {
        const gap = weak.sessions * (overall - weak.v);
        push({ id: `web_source_weak:${weak.name.toLowerCase()}`, kind: "web_source_weak", theme: "money", tone: "warn", score: Math.min(88, 66 + weak.share * 40), subject: weak.name, params: { days: W, valueType, sessions: Math.round(weak.sessions), share: r2(weak.share), per100: r1(weak.v * 100), overallPer100: r1(overall * 100), gap: Math.round(gap) } });
      }
    }
  }

  // ----- Trang: rò rỉ khách (thoát nhiều) và trang chuyển đổi tốt -----
  if (col.trang && T.sessions > 0) {
    const byPage = new Map<string, { sessions: number; conv: number; bw: number; bs: number }>();
    for (const r of recs) {
      if (!inWin(r.date, cur) || !r.page) continue;
      const c = byPage.get(r.page) ?? byPage.set(r.page, { sessions: 0, conv: 0, bw: 0, bs: 0 }).get(r.page)!;
      c.sessions += r.sessions;
      c.conv += r.conv;
      if (r.hasBounce) {
        c.bw += r.bw;
        c.bs += r.sessions;
      }
    }
    const pageTotal = sum([...byPage.values()].map((c) => c.sessions));
    const pageBw = sum([...byPage.values()].map((c) => c.bw));
    const pageBs = sum([...byPage.values()].map((c) => c.bs));
    const overallBounce = pageBs > 0 ? pageBw / pageBs / 100 : null;
    const pages = [...byPage.entries()].map(([name, c]) => ({ name, ...c, bounce: c.bs > 0 ? c.bw / c.bs / 100 : null })).filter((x) => x.sessions >= Math.max(MIN_SESSIONS, pageTotal * 0.05)).sort((a, b) => b.sessions - a.sessions);
    report.blocks.push({ type: "pages", days: W, rows: pages.slice(0, 8).map((x): PageRow => ({ name: x.name, sessions: x.sessions, bounce: x.bounce, cr: hasConv ? x.conv / x.sessions : null })) });
    if (overallBounce !== null) {
      const leaks = pages.filter((x) => x.bounce !== null && x.bounce >= overallBounce + 0.15).map((x) => ({ ...x, leak: x.sessions * (x.bounce! - overallBounce) })).sort((a, b) => b.leak - a.leak).slice(0, 2);
      for (const x of leaks) push({ id: `web_page_leak:${x.name.toLowerCase()}`, kind: "web_page_leak", theme: "money", tone: "warn", score: Math.min(86, 64 + (x.leak / pageTotal) * 200), subject: x.name, params: { days: W, sessions: Math.round(x.sessions), bounce: r2(x.bounce!), overallBounce: r2(overallBounce), leak: Math.round(x.leak) } });
    }
    if (hasConv) {
      const overallCr = cr(T);
      const best = overallCr ? pages.filter((x) => x.conv >= 5 && x.conv / x.sessions >= overallCr * 1.5 && x.sessions / pageTotal <= 0.25).sort((a, b) => b.conv / b.sessions - a.conv / a.sessions)[0] : undefined;
      if (best && overallCr) push({ id: `web_page_best:${best.name.toLowerCase()}`, kind: "web_page_best", theme: "growth", tone: "good", score: 66, subject: best.name, params: { days: W, sessions: Math.round(best.sessions), share: r2(best.sessions / pageTotal), cr: Math.round((best.conv / best.sessions) * 10000) / 10000, overallCr: Math.round(overallCr * 10000) / 10000, ratio: r1(best.conv / best.sessions / overallCr) } });
    }
  }

  // ----- Ngày trong tuần (cần ≥ 8 tuần) -----
  const daily = new Map<string, number>();
  for (const r of recs) daily.set(r.date, (daily.get(r.date) ?? 0) + (hasConv ? r.conv : r.sessions));
  if (span >= 56) {
    const stats = [...groupBy([...daily.entries()], ([d]) => weekdayOf(d)).entries()].filter(([, xs]) => xs.length >= 6).map(([wd, xs]) => ({ wd, v: median(xs.map((x) => x[1])) }));
    if (stats.length === 7) {
      const best = [...stats].sort((a, b) => b.v - a.v)[0]!;
      const rest = mean(stats.filter((s) => s.wd !== best.wd).map((s) => s.v));
      const ratio = rest > 0 ? best.v / rest : 0;
      if (ratio >= 1.2) push({ id: "web_weekday", kind: "web_weekday", theme: "timing", tone: "info", score: 52 + Math.min(10, (ratio - 1.2) * 20), params: { metric: hasConv ? "conv" : "sessions", weekday: best.wd, median: r1(best.v), restMedian: r1(rest), ratio: r2(ratio) } });
    }
  }
  const weekly = new Map<string, number>();
  const sessionsByDate = new Map<string, number>();
  for (const r of recs) sessionsByDate.set(r.date, (sessionsByDate.get(r.date) ?? 0) + r.sessions);
  for (const [d, v] of sessionsByDate) weekly.set(weekStart(d), (weekly.get(weekStart(d)) ?? 0) + v);
  const fullWeeks = [...weekly.entries()].filter(([w]) => w >= dataMin && addDays(w, 6) <= dataMax).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (fullWeeks.length >= 4) report.blocks.push({ type: "line", key: "weekly_sessions", points: fullWeeks.slice(-12).map(([w, v]) => ({ label: `${w.slice(8, 10)}/${w.slice(5, 7)}`, value: v })) });

  report.insights = out.sort((a, b) => b.score - a.score);
  return report;
}

// ===================================================================================================================
// Search Console
// ===================================================================================================================
/**
 * Tỷ lệ nhấp tham khảo theo vị trí tìm kiếm (mức phổ biến trong các nghiên cứu SEO công khai; thực tế khác nhau theo ngành và loại từ khoá).
 * Chỉ dùng để ƯỚC TÍNH lượt nhấp có thể thêm, luôn ghi rõ là ước tính.
 */
const CTR_CURVE = [0.276, 0.158, 0.11, 0.084, 0.063, 0.049, 0.039, 0.031, 0.026, 0.022];
export function expectedCtr(position: number): number {
  const p = Math.max(1, position);
  if (p <= 10) {
    const lo = Math.floor(p);
    const hi = Math.min(10, lo + 1);
    return CTR_CURVE[lo - 1]! + (CTR_CURVE[hi - 1]! - CTR_CURVE[lo - 1]!) * (p - lo);
  }
  return Math.max(0.004, 0.022 - ((p - 10) / 10) * 0.016);
}
/** Vị trí mục tiêu khi "đẩy lên top 5". */
export const TARGET_POSITION = 5;
const PER_MONTH = 30;

interface QAgg {
  clicks: number;
  imp: number;
  posW: number;
  posImp: number;
}

export function analyzeSeo(ctx: Ctx): InsightReport {
  const { col, rows, dataMax } = ctx;
  interface SRec { date: string; q: string; clicks: number; imp: number; pos: number | null }
  const recs: SRec[] = [];
  for (const r of rows) {
    const date = dayOf(r[col.ngay!]);
    const clicks = num(r[col.nhap_chuot!]);
    const imp = num(r[col.hien_thi!]);
    if (!date || clicks === null || imp === null) continue;
    recs.push({ date, q: col.truy_van ? (str(r[col.truy_van]) ?? "") : "", clicks, imp, pos: col.vi_tri ? num(r[col.vi_tri]) : null });
  }
  const report: InsightReport = { profile: "seo", asOf: dataMax, tiles: [], insights: [], blocks: [], notes: [] };
  if (recs.length === 0) return report;
  if (!col.vi_tri) report.notes.push({ kind: "no_position", params: {} });
  const { dataMin, span, W, cur, prev, hasPrev } = periods(recs.map((r) => r.date), dataMax);
  if (span < 14) report.notes.push({ kind: "short_data", params: { days: span, need: 14 } });

  const agg = (win: Win) => {
    const total: QAgg = { clicks: 0, imp: 0, posW: 0, posImp: 0 };
    const byQ = new Map<string, QAgg>();
    for (const r of recs) {
      if (!inWin(r.date, win)) continue;
      total.clicks += r.clicks;
      total.imp += r.imp;
      if (r.pos !== null) {
        total.posW += r.pos * r.imp;
        total.posImp += r.imp;
      }
      if (!r.q) continue;
      const a = byQ.get(r.q) ?? byQ.set(r.q, { clicks: 0, imp: 0, posW: 0, posImp: 0 }).get(r.q)!;
      a.clicks += r.clicks;
      a.imp += r.imp;
      if (r.pos !== null) {
        a.posW += r.pos * r.imp;
        a.posImp += r.imp;
      }
    }
    return { total, byQ };
  };
  const C = agg(cur);
  const P = agg(prev);
  const posOf = (a: QAgg) => (a.posImp > 0 ? a.posW / a.posImp : null);
  const ctrOf = (a: QAgg) => (a.imp > 0 ? a.clicks / a.imp : null);
  report.tiles = [
    { key: "seo_clicks", value: C.total.clicks, prev: hasPrev ? P.total.clicks : null, days: W },
    { key: "seo_impressions", value: C.total.imp, prev: hasPrev ? P.total.imp : null, days: W },
    { key: "seo_ctr", value: ctrOf(C.total), prev: hasPrev ? ctrOf(P.total) : null, days: W, ratio: true },
  ];
  if (col.vi_tri) report.tiles.push({ key: "seo_position", value: posOf(C.total), prev: hasPrev ? posOf(P.total) : null, days: W, decimal: true, lowerIsBetter: true });

  const out: Insight[] = [];
  const push = (i: Insight) => out.push(i);
  const scale = PER_MONTH / W;
  const minImp = (n: number) => Math.max(40, Math.round((n * W) / 28));

  // ----- Xu hướng lượt nhấp, kèm nguyên nhân (hiển thị giảm hay tỷ lệ nhấp giảm) -----
  if (hasPrev && P.total.clicks >= 50) {
    const pct = C.total.clicks / P.total.clicks - 1;
    const impPct = P.total.imp > 0 ? C.total.imp / P.total.imp - 1 : 0;
    const ctrCur = ctrOf(C.total) ?? 0;
    const ctrPrev = ctrOf(P.total) ?? 0;
    const ctrPct = ctrPrev > 0 ? ctrCur / ctrPrev - 1 : 0;
    const dir = pct <= -0.2 ? "down" : pct >= 0.2 ? "up" : null;
    if (dir) {
      const cause = dir === "up" ? "none" : impPct <= -0.15 && ctrPct <= -0.15 ? "both" : impPct <= -0.15 ? "impressions" : ctrPct <= -0.15 ? "ctr" : "none";
      push({ id: "seo_trend", kind: "seo_trend", theme: "trend", tone: dir === "up" ? "good" : "warn", score: Math.min(95, 78 + Math.abs(pct) * 40), params: { dir, cause, days: W, clicks: Math.round(C.total.clicks), prevClicks: Math.round(P.total.clicks), pct: r2(pct), impPct: r2(impPct), ctr: Math.round(ctrCur * 10000) / 10000, prevCtr: Math.round(ctrPrev * 10000) / 10000, lost: dir === "down" ? Math.round(P.total.clicks - C.total.clicks) : 0 } });
    }
  }

  if (col.truy_van && col.vi_tri) {
    const qs = [...C.byQ.entries()].map(([name, a]) => ({ name, ...a, pos: posOf(a), ctr: ctrOf(a) ?? 0, prevClicks: P.byQ.get(name)?.clicks ?? 0 }));
    // ----- Từ khoá gần top: đẩy lên top 5 thì thêm bao nhiêu lượt nhấp mỗi tháng -----
    const near = qs.filter((x) => x.pos !== null && x.pos > TARGET_POSITION + 1 && x.pos <= 20 && x.imp >= minImp(100)).map((x) => ({ ...x, gain: x.imp * (expectedCtr(TARGET_POSITION) - expectedCtr(x.pos!)) * scale })).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain);
    const nearTotal = sum(near.slice(0, 10).map((x) => x.gain));
    if (near.length > 0 && nearTotal >= 20) {
      const p: Insight["params"] = { days: W, n: Math.min(10, near.length), total: Math.round(nearTotal), name1: near[0]!.name, pos1: r1(near[0]!.pos!), gain1: Math.round(near[0]!.gain), target: TARGET_POSITION };
      if (near[1]) Object.assign(p, { name2: near[1].name, pos2: r1(near[1].pos!), gain2: Math.round(near[1].gain) });
      push({ id: "seo_quickwins", kind: "seo_quickwins", theme: "money", tone: "good", score: Math.min(92, 72 + Math.min(18, nearTotal / 20)), params: p });
    }
    // ----- Đã trên trang 1 nhưng ít người bấm: chỉnh tiêu đề và mô tả -----
    const gap = qs.filter((x) => x.pos !== null && x.pos <= 10 && x.imp >= minImp(300) && x.ctr < expectedCtr(x.pos!) * 0.6).map((x) => ({ ...x, gain: x.imp * (expectedCtr(x.pos!) * 0.8 - x.ctr) * scale })).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain);
    const gapTotal = sum(gap.slice(0, 10).map((x) => x.gain));
    if (gap.length > 0 && gapTotal >= 20) {
      const p: Insight["params"] = { days: W, n: Math.min(10, gap.length), total: Math.round(gapTotal), name1: gap[0]!.name, pos1: r1(gap[0]!.pos!), ctr1: Math.round(gap[0]!.ctr * 10000) / 10000, gain1: Math.round(gap[0]!.gain) };
      if (gap[1]) Object.assign(p, { name2: gap[1].name, pos2: r1(gap[1].pos!), gain2: Math.round(gap[1].gain) });
      push({ id: "seo_ctr_gap", kind: "seo_ctr_gap", theme: "money", tone: "info", score: Math.min(88, 66 + Math.min(18, gapTotal / 20)), params: p });
    }
    report.blocks.push({
      type: "queries",
      days: W,
      rows: [...qs].sort((a, b) => b.clicks - a.clicks).slice(0, 12).map((x): QueryRow => ({ name: x.name, clicks: x.clicks, prevClicks: x.prevClicks, impressions: x.imp, ctr: x.ctr, position: x.pos, gain: Math.round(near.find((n) => n.name === x.name)?.gain ?? gap.find((n) => n.name === x.name)?.gain ?? 0) || null })),
    });
  }
  if (col.truy_van) {
    // ----- Từ khoá đang mất lượt nhấp -----
    if (hasPrev) {
      const dropped = [...P.byQ.entries()].map(([name, a]) => ({ name, prev: a.clicks, now: C.byQ.get(name)?.clicks ?? 0 })).filter((x) => x.prev - x.now >= 20 && x.now <= x.prev * 0.7).sort((a, b) => b.prev - b.now - (a.prev - a.now));
      const lost = sum(dropped.map((x) => x.prev - x.now));
      if (dropped.length > 0 && lost >= 40) {
        const p: Insight["params"] = { days: W, n: dropped.length, lost: Math.round(lost), name1: dropped[0]!.name, prev1: Math.round(dropped[0]!.prev), now1: Math.round(dropped[0]!.now) };
        if (dropped[1]) Object.assign(p, { name2: dropped[1].name, prev2: Math.round(dropped[1].prev), now2: Math.round(dropped[1].now) });
        push({ id: "seo_decline", kind: "seo_decline", theme: "trend", tone: "warn", score: Math.min(90, 70 + lost / 20), params: p });
      }
    }
    // ----- Phụ thuộc vào vài từ khoá -----
    const ranked = [...C.byQ.entries()].sort((a, b) => b[1].clicks - a[1].clicks);
    if (ranked.length >= 20 && C.total.clicks >= 100) {
      const top3 = sum(ranked.slice(0, 3).map(([, a]) => a.clicks));
      if (top3 / C.total.clicks >= 0.5) push({ id: "seo_concentration", kind: "seo_concentration", theme: "growth", tone: "warn", score: 58, params: { days: W, share: r2(top3 / C.total.clicks), n: ranked.length, name1: ranked[0]![0] } });
    }
  }

  const clicksByDate = new Map<string, number>();
  for (const r of recs) clicksByDate.set(r.date, (clicksByDate.get(r.date) ?? 0) + r.clicks);
  const weekly = new Map<string, number>();
  for (const [d, v] of clicksByDate) weekly.set(weekStart(d), (weekly.get(weekStart(d)) ?? 0) + v);
  const fullWeeks = [...weekly.entries()].filter(([w]) => w >= dataMin && addDays(w, 6) <= dataMax).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (fullWeeks.length >= 4) report.blocks.push({ type: "line", key: "weekly_clicks", points: fullWeeks.slice(-12).map(([w, v]) => ({ label: `${w.slice(8, 10)}/${w.slice(5, 7)}`, value: v })) });

  report.insights = out.sort((a, b) => b.score - a.score);
  return report;
}
