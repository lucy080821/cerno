import { MIN_IMPRESSIONS, MIN_SPEND } from "../todos/ad";
import { addDays, daysBetween, dayOf, inWin, num, str, windowEnding, type Win } from "../todos/helpers";
import type { Ctx } from "../todos/types";
import { fitBudgetModel } from "./ad-forecast";
import { DEFAULT_AD_BENCH } from "./ad-verdict";
import { windowDays } from "./daily";
import { groupBy, mean, median, r1, r2, sum, weekStart, weekdayOf } from "./stats";
import type { AdTotals, BudgetModel, CampaignRow, Insight, InsightReport, Tile } from "./types";

interface Rec {
  date: string;
  plat: string;
  camp: string;
  spend: number;
  impr: number;
  clicks: number;
  conv: number;
  rev: number;
}

interface Agg {
  name: string;
  plat: string;
  spend: number;
  impr: number;
  clicks: number;
  conv: number;
  rev: number;
}

const emptyAgg = (name: string, plat: string): Agg => ({ name, plat, spend: 0, impr: 0, clicks: 0, conv: 0, rev: 0 });
const add = (a: Agg, r: Rec) => {
  a.spend += r.spend;
  a.impr += r.impr;
  a.clicks += r.clicks;
  a.conv += r.conv;
  a.rev += r.rev;
};
const MAX_MODELS = 10;

/**
 * Phân tích quảng cáo đa nền tảng (một dòng một ngày một chiến dịch): tiền đang thất thoát ở đâu, nên dồn ngân sách sang đâu, chiến dịch nào đang
 * "mỏi", ngày nào hiệu quả nhất, cùng mô hình ước tính doanh thu theo ngân sách. Số tiền "có thể thêm" luôn là ƯỚC TÍNH kèm giả định ghi rõ trong
 * tham số (chiết khấu khi tăng ngân sách), không phải cam kết.
 */
export function analyzeAds(ctx: Ctx): InsightReport {
  const { col, rows, dataMax } = ctx;
  const recs: Rec[] = [];
  for (const r of rows) {
    const date = dayOf(r[col.ngay!]);
    const camp = str(r[col.chien_dich!]);
    if (!date || !camp) continue;
    recs.push({
      date,
      plat: col.nen_tang ? (str(r[col.nen_tang]) ?? "") : "",
      camp,
      spend: num(r[col.chi_phi!]) ?? 0,
      impr: col.hien_thi ? (num(r[col.hien_thi]) ?? 0) : 0,
      clicks: col.nhap_chuot ? (num(r[col.nhap_chuot]) ?? 0) : 0,
      conv: col.chuyen_doi ? (num(r[col.chuyen_doi]) ?? 0) : 0,
      rev: col.doanh_thu_qc ? (num(r[col.doanh_thu_qc]) ?? 0) : 0,
    });
  }
  const report: InsightReport = { profile: "ad", asOf: dataMax, tiles: [], insights: [], blocks: [], notes: [] };
  if (recs.length === 0) return report;
  const hasRev = !!col.doanh_thu_qc;
  const hasConv = !!col.chuyen_doi;
  if (!hasRev) report.notes.push({ kind: "no_revenue", params: {} });
  if (!hasConv) report.notes.push({ kind: "no_conversions", params: {} });
  const dataMin = recs.reduce((m, r) => (r.date < m ? r.date : m), recs[0]!.date);
  const span = daysBetween(dataMin, dataMax) + 1;
  const W = windowDays(span);
  const cur: Win = windowEnding(dataMax, W);
  const prev: Win = windowEnding(addDays(dataMax, -W), W);
  const hasPrev = span >= W * 2;
  if (span < 14) report.notes.push({ kind: "short_data", params: { days: span, need: 14 } });

  // ----- Gộp theo chiến dịch (kèm nền tảng) cho hai kỳ -----
  const campCur = new Map<string, Agg>();
  const campPrev = new Map<string, Agg>();
  const total = emptyAgg("", "");
  const totalPrev = emptyAgg("", "");
  for (const r of recs) {
    const key = `${r.plat}\u0000${r.camp}`;
    if (inWin(r.date, cur)) {
      add(campCur.get(key) ?? campCur.set(key, emptyAgg(r.camp, r.plat)).get(key)!, r);
      add(total, r);
    } else if (hasPrev && inWin(r.date, prev)) {
      add(campPrev.get(key) ?? campPrev.set(key, emptyAgg(r.camp, r.plat)).get(key)!, r);
      add(totalPrev, r);
    }
  }
  const camps = [...campCur.entries()].map(([key, a]) => ({ key, a })).sort((x, y) => y.a.spend - x.a.spend);
  const bar = Math.max(MIN_SPEND, total.spend * 0.03);
  const roasOf = (a: Agg) => (hasRev && a.spend > 0 ? a.rev / a.spend : null);
  const cpaOf = (a: Agg) => (hasConv && a.conv > 0 ? a.spend / a.conv : null);
  const ctrOf = (a: Agg) => (a.impr > 0 && col.nhap_chuot ? a.clicks / a.impr : null);
  /** Tỷ lệ chuyển đổi = chuyển đổi / lượt nhấp. */
  const cvrOf = (a: Agg) => (hasConv && col.nhap_chuot && a.clicks > 0 ? a.conv / a.clicks : null);
  const label = (a: Agg) => (a.plat ? `${a.name} (${a.plat})` : a.name);

  // ----- Thẻ số liệu -----
  const tiles: Tile[] = [{ key: "ad_spend", value: total.spend, prev: hasPrev ? totalPrev.spend : null, days: W }];
  if (hasRev) {
    tiles.push({ key: "ad_revenue", value: total.rev, prev: hasPrev ? totalPrev.rev : null, days: W });
    tiles.push({ key: "ad_roas", value: roasOf(total), prev: hasPrev ? roasOf(totalPrev) : null, days: W, multiple: true });
  }
  if (hasConv) tiles.push({ key: "ad_cpa", value: cpaOf(total), prev: hasPrev ? cpaOf(totalPrev) : null, days: W, lowerIsBetter: true });
  if (col.hien_thi && col.nhap_chuot && total.impr > 0) tiles.push({ key: "ad_ctr", value: ctrOf(total), prev: hasPrev ? ctrOf(totalPrev) : null, days: W, ratio: true });
  if (hasConv && col.nhap_chuot && total.clicks > 0) tiles.push({ key: "ad_cvr", value: cvrOf(total), prev: hasPrev ? cvrOf(totalPrev) : null, days: W, ratio: true });
  report.tiles = tiles;

  report.blocks.push({
    type: "campaigns",
    days: W,
    minSpend: bar,
    rows: camps.slice(0, 10).map(({ key, a }): CampaignRow => ({ name: a.name, platform: a.plat, spend: a.spend, prevSpend: campPrev.get(key)?.spend ?? 0, revenue: hasRev ? a.rev : null, conversions: hasConv ? a.conv : null, roas: roasOf(a), cpa: cpaOf(a), ctr: ctrOf(a), cvr: cvrOf(a) })),
  });

  // ----- Số liệu để đánh giá hiệu quả (tổng thể + từng nền tảng) so với mức chuẩn -----
  if (hasRev || hasConv) {
    const totals = (a: Agg, name: string): AdTotals => ({ name, spend: a.spend, revenue: hasRev ? a.rev : null, conversions: hasConv ? a.conv : null, ctr: ctrOf(a), cvr: cvrOf(a) });
    const byPlat = new Map<string, Agg>();
    for (const { a } of camps) {
      if (!a.plat) continue;
      const p = byPlat.get(a.plat) ?? byPlat.set(a.plat, emptyAgg(a.plat, a.plat)).get(a.plat)!;
      add(p, { date: "", plat: a.plat, camp: a.name, spend: a.spend, impr: a.impr, clicks: a.clicks, conv: a.conv, rev: a.rev });
    }
    report.blocks.push({
      type: "ad_scale",
      days: W,
      rows: camps.slice(0, 40).map(({ a }) => ({ name: a.name, platform: a.plat, spend: a.spend, clicks: col.nhap_chuot ? a.clicks : 0, conversions: hasConv ? a.conv : null, revenue: hasRev ? a.rev : null })),
    });
    report.blocks.push({ type: "ad_verdict", days: W, minSpend: bar, bench: DEFAULT_AD_BENCH, total: totals(total, ""), platforms: [...byPlat.values()].sort((x, y) => y.spend - x.spend).slice(0, 6).map((p) => totals(p, p.plat)) });
  }

  const out: Insight[] = [];
  const push = (i: Insight) => out.push(i);
  const overallRoas = roasOf(total);

  // ----- Tiền đang thất thoát: chiến dịch tốn tiền mà không ra kết quả hoặc lỗ -----
  if (hasRev || hasConv) {
    const flagged: { a: Agg; loss: number; kind: "no_result" | "loss" }[] = [];
    for (const { a } of camps) {
      if (a.spend < bar) continue;
      if (hasConv && a.conv === 0 && (!hasRev || a.rev === 0)) flagged.push({ a, loss: a.spend, kind: "no_result" });
      else if (hasRev && a.rev < a.spend) flagged.push({ a, loss: a.spend - a.rev, kind: "loss" });
    }
    flagged.sort((x, y) => y.loss - x.loss);
    const loss = sum(flagged.map((f) => f.loss));
    if (flagged.length > 0 && loss >= Math.max(MIN_SPEND, total.spend * 0.05)) {
      const params: Insight["params"] = { days: W, loss: Math.round(loss), spend: Math.round(total.spend), share: r2(loss / total.spend), n: flagged.length, name1: label(flagged[0]!.a), loss1: Math.round(flagged[0]!.loss), kind1: flagged[0]!.kind };
      if (flagged[1]) Object.assign(params, { name2: label(flagged[1].a), loss2: Math.round(flagged[1].loss), kind2: flagged[1].kind });
      push({ id: "ad_waste", kind: "ad_waste", theme: "money", tone: "warn", score: Math.min(98, 84 + (loss / total.spend) * 40), params });
    }
  }

  // ----- Dồn ngân sách: từ chiến dịch kém sang chiến dịch tốt -----
  if (hasRev && overallRoas !== null && overallRoas > 0) {
    const eligible = camps.filter(({ a }) => a.spend >= bar && (!hasConv || a.conv >= 5 || a.rev > 0)).map(({ a }) => ({ a, roas: roasOf(a)! }));
    if (eligible.length >= 2) {
      const sorted = [...eligible].sort((x, y) => y.roas - x.roas);
      const best = sorted[0]!;
      const worst = sorted[sorted.length - 1]!;
      const MOVE = 0.2;
      const HAIRCUT = 0.5;
      if (best.roas > 1 && best.roas >= overallRoas * 1.3 && worst.roas <= overallRoas * 0.7 && best !== worst) {
        const move = worst.a.spend * MOVE;
        const gain = move * (best.roas * HAIRCUT - worst.roas);
        if (gain > 0 && gain >= worst.a.spend * 0.02) {
          push({ id: "ad_reallocate", kind: "ad_reallocate", theme: "money", tone: "info", score: Math.min(92, 70 + (gain / total.rev) * 100), params: { days: W, best: label(best.a), bestRoas: r2(best.roas), worst: label(worst.a), worstRoas: r2(worst.roas), overallRoas: r2(overallRoas), move: Math.round(move), gain: Math.round(gain), haircut: HAIRCUT } });
        }
      }
    }
  }

  // ----- So sánh nền tảng -----
  if (col.nen_tang && (hasRev || hasConv)) {
    const plats = new Map<string, Agg>();
    for (const { a } of camps) add(plats.get(a.plat) ?? plats.set(a.plat, emptyAgg(a.plat, a.plat)).get(a.plat)!, { date: "", plat: a.plat, camp: a.name, spend: a.spend, impr: a.impr, clicks: a.clicks, conv: a.conv, rev: a.rev });
    const list = [...plats.values()].filter((p) => p.plat && p.spend >= bar);
    const metric = hasRev ? "roas" : "cpa";
    const val = (p: Agg) => (metric === "roas" ? roasOf(p) : cpaOf(p));
    const ranked = list.filter((p) => val(p) !== null && (val(p) as number) > 0).sort((x, y) => (metric === "roas" ? (val(y) as number) - (val(x) as number) : (val(x) as number) - (val(y) as number)));
    if (ranked.length >= 2) {
      const best = ranked[0]!;
      const worst = ranked[ranked.length - 1]!;
      const ratio = metric === "roas" ? (val(best) as number) / (val(worst) as number) : (val(worst) as number) / (val(best) as number);
      if (ratio >= 1.4) push({ id: "ad_platform", kind: "ad_platform", theme: "platform", tone: "info", score: 62 + Math.min(14, (ratio - 1.4) * 10), params: { metric, days: W, best: best.plat, bestVal: r2(val(best) as number), worst: worst.plat, worstVal: r2(val(worst) as number), ratio: r1(ratio), worstShare: r2(worst.spend / total.spend) } });
    }
  }

  // ----- Xu hướng chung: chi và hiệu quả so với kỳ trước -----
  if (hasPrev && totalPrev.spend > 0 && total.spend > 0) {
    const metric = hasRev ? "roas" : hasConv ? "cpa" : null;
    if (metric) {
      const effCur = metric === "roas" ? roasOf(total) : cpaOf(total);
      const effPrev = metric === "roas" ? roasOf(totalPrev) : cpaOf(totalPrev);
      if (effCur !== null && effPrev !== null && effCur > 0 && effPrev > 0) {
        const eff = metric === "roas" ? effCur / effPrev - 1 : effPrev / effCur - 1; // dương = hiệu quả tốt lên
        const spendPct = total.spend / totalPrev.spend - 1;
        const dir = eff <= -0.15 ? (spendPct >= 0.15 ? "spend_up_eff_down" : "eff_down") : eff >= 0.15 ? "eff_up" : null;
        if (dir) {
          const params: Insight["params"] = { metric, dir, days: W, spend: Math.round(total.spend), prevSpend: Math.round(totalPrev.spend), eff: r2(effCur), prevEff: r2(effPrev), pct: r2(eff), spendPct: r2(spendPct) };
          if (metric === "roas" && eff < 0) params.lost = Math.round(total.spend * (effPrev - effCur));
          push({ id: "ad_trend", kind: "ad_trend", theme: "trend", tone: eff > 0 ? "good" : "warn", score: Math.min(95, 76 + Math.abs(eff) * 40), params });
        }
      }
    }
  }

  // ----- Chiến dịch "mỏi": CTR tụt mạnh so với kỳ trước -----
  if (hasPrev && col.hien_thi && col.nhap_chuot) {
    const tired = camps
      .map(({ key, a }) => ({ a, p: campPrev.get(key) }))
      .filter(({ a, p }) => p && a.spend >= bar && a.impr >= MIN_IMPRESSIONS && p.impr >= MIN_IMPRESSIONS && p.clicks >= 100 && a.clicks / a.impr <= (p.clicks / p.impr) * 0.75)
      .sort((x, y) => y.a.spend - x.a.spend)
      .slice(0, 2);
    for (const { a, p } of tired) {
      push({ id: `ad_fatigue:${(a.plat + a.name).toLowerCase()}`, kind: "ad_fatigue", theme: "content", tone: "warn", score: 72, subject: label(a), params: { days: W, ctr: Math.round((a.clicks / a.impr) * 10000) / 10000, prevCtr: Math.round((p!.clicks / p!.impr) * 10000) / 10000, spend: Math.round(a.spend) } });
    }
  }

  // ----- Ngày trong tuần hiệu quả nhất (cần ≥ 8 tuần) -----
  const byDate = new Map<string, { spend: number; val: number }>();
  for (const r of recs) {
    const c = byDate.get(r.date) ?? byDate.set(r.date, { spend: 0, val: 0 }).get(r.date)!;
    c.spend += r.spend;
    c.val += hasRev ? r.rev : r.conv;
  }
  if ((hasRev || hasConv) && span >= 56) {
    const days = [...byDate.entries()].filter(([, c]) => c.spend > 0).map(([d, c]) => ({ d, spend: c.spend, eff: c.val / c.spend, wd: weekdayOf(d) }));
    const byWd = groupBy(days, (x) => x.wd);
    const stats = [...byWd.entries()].filter(([, xs]) => xs.length >= 6).map(([wd, xs]) => ({ wd, eff: median(xs.map((x) => x.eff)), spend: sum(xs.map((x) => x.spend)), n: xs.length }));
    if (stats.length === 7) {
      const best = [...stats].sort((x, y) => y.eff - x.eff)[0]!;
      const rest = mean(stats.filter((s) => s.wd !== best.wd).map((s) => s.eff));
      const ratio = rest > 0 ? best.eff / rest : 0;
      if (ratio >= 1.25) {
        const totalSpend = sum(stats.map((s) => s.spend));
        push({ id: "ad_weekday", kind: "ad_weekday", theme: "timing", tone: "info", score: 54 + Math.min(12, (ratio - 1.25) * 20), params: { metric: hasRev ? "roas" : "conv", weekday: best.wd, eff: hasRev ? r2(best.eff) : r2(best.eff * 1_000_000), restEff: hasRev ? r2(rest) : r2(rest * 1_000_000), ratio: r2(ratio), spendShare: r2(best.spend / totalSpend) } });
      }
    }
  }

  // ----- Chi mỗi tuần (tuần trọn vẹn) -----
  const weekly = new Map<string, number>();
  for (const [d, c] of byDate) weekly.set(weekStart(d), (weekly.get(weekStart(d)) ?? 0) + c.spend);
  const fullWeeks = [...weekly.entries()].filter(([w]) => w >= dataMin && addDays(w, 6) <= dataMax).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (fullWeeks.length >= 4) report.blocks.push({ type: "line", key: "weekly_spend", points: fullWeeks.slice(-12).map(([w, v]) => ({ label: `${w.slice(8, 10)}/${w.slice(5, 7)}`, value: v })) });

  // ----- Mô hình ước lượng theo ngân sách (toàn tài khoản, từng nền tảng, vài chiến dịch lớn) -----
  if (hasRev || hasConv) {
    const since = addDays(dataMax, -89);
    const series = (pred: (r: Rec) => boolean) => {
      const m = new Map<string, { spend: number; value: number }>();
      for (const r of recs) {
        if (r.date < since || !pred(r)) continue;
        const c = m.get(r.date) ?? m.set(r.date, { spend: 0, value: 0 }).get(r.date)!;
        c.spend += r.spend;
        c.value += hasRev ? r.rev : r.conv;
      }
      return [...m.values()];
    };
    const models: BudgetModel[] = [];
    const tryAdd = (m: BudgetModel | null) => m && models.length < MAX_MODELS && models.push(m);
    tryAdd(fitBudgetModel(series(() => true), "all", ""));
    const platSpend = [...groupBy(recs.filter((r) => r.date >= since && r.plat), (r) => r.plat).entries()].map(([p, xs]) => ({ p, s: sum(xs.map((x) => x.spend)) })).sort((a, b) => b.s - a.s);
    if (platSpend.length >= 2) for (const { p } of platSpend.slice(0, 4)) tryAdd(fitBudgetModel(series((r) => r.plat === p), "platform", p));
    for (const { a } of camps.slice(0, 5)) tryAdd(fitBudgetModel(series((r) => r.camp === a.name && r.plat === a.plat), "campaign", label(a)));
    if (models.length > 0) report.blocks.push({ type: "budget", metric: hasRev ? "revenue" : "conversions", models });
  }

  report.insights = out.sort((a, b) => b.score - a.score);
  return report;
}
