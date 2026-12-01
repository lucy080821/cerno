import { daysBetween, dayOf, num, str } from "../todos/helpers";
import type { Ctx } from "../todos/types";
import { groupBy, median, r1, r2, sum, weekdayOf } from "./stats";
import type { Block, Insight, InsightReport, Tile, VideoItem } from "./types";

/** Video đăng chưa đủ ngần này ngày thì lượt xem chưa "chín": không đem so với video cũ. */
export const MATURE_DAYS = 21;
export const MIN_MATURE = 8;
const POOL_DAYS = 540;

export const DURATION_BUCKETS = [
  { key: "short", max: 60 },
  { key: "1_4", max: 240 },
  { key: "4_10", max: 600 },
  { key: "10_20", max: 1200 },
  { key: "20_plus", max: Infinity },
] as const;
export const durationBucket = (seconds: number): string => DURATION_BUCKETS.find((b) => seconds <= b.max)!.key;

export interface Vid {
  title: string;
  date: string;
  views: number;
  likes: number | null;
  comments: number | null;
  dur: number | null;
  subs: number | null;
  age: number;
  er: number | null;
}

const QUESTION = /\?|tại sao|vì sao|làm sao|như thế nào|có nên|bao nhiêu|là gì/;
const BRACKET = /[[(【]/;
const CAPS = /(?:^|[^\p{L}])\p{Lu}{4,}(?:$|[^\p{L}])/u;
export const TITLE_FEATURES: { key: string; test: (title: string) => boolean }[] = [
  { key: "number", test: (t) => /\d/.test(t) },
  { key: "question", test: (t) => QUESTION.test(t.toLowerCase()) },
  { key: "bracket", test: (t) => BRACKET.test(t) },
  { key: "caps", test: (t) => CAPS.test(t) },
  { key: "long", test: (t) => t.length >= 60 },
];

const STOP = new Set(
  ("và,của,cho,với,các,những,một,này,khi,thì,là,có,được,trong,để,không,rất,nhưng,cũng,đã,sẽ,đang,từ,như,về,ra,vào,lên,tôi,mình,bạn,chúng,ta,nó,đó,nào,ai,gì,sao,tập,phần,số,full,the,and,for,with,how,what,you,your,this,that,from,are,was,why,not,can,all,new,mới,cách")
    .split(","),
);

const tokens = (title: string): string[] => title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Các cụm 1–2 từ của tiêu đề (bỏ từ nối, số thuần, từ quá ngắn). */
export function ngramsOf(title: string): Set<string> {
  const ts = tokens(title);
  const ok = (t: string) => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t);
  const out = new Set<string>();
  ts.forEach((t, i) => {
    if (ok(t)) out.add(t);
    const n = ts[i + 1];
    if (n && ok(t) && ok(n)) out.add(`${t} ${n}`);
  });
  return out;
}

const jaccard = (a: Set<number>, b: Set<number>): number => {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
};

export interface TopicCandidate {
  g: string;
  /** Chỉ số (trong danh sách đã đưa vào) của các video có cụm từ này. */
  s: Set<number>;
  ratio: number;
  withMed: number;
  withoutMed: number;
}

/**
 * Các cụm từ 1–2 từ trong tiêu đề kèm "lift" = trung vị lượt xem của video CÓ cụm so với video KHÔNG có. Chỉ lấy cụm có ít nhất
 * `minCount` video và không quá một nửa số video (cụm có ở hầu hết video thì không phân biệt được gì).
 */
export function topicCandidates(titled: Vid[], minCount: number): TopicCandidate[] {
  const med = (xs: Vid[]) => median(xs.map((v) => v.views));
  const sets = new Map<string, Set<number>>();
  titled.forEach((v, i) => {
    for (const g of ngramsOf(v.title)) (sets.get(g) ?? sets.set(g, new Set()).get(g)!).add(i);
  });
  return [...sets.entries()]
    .filter(([, s]) => s.size >= minCount && s.size <= titled.length * 0.5)
    .map(([g, s]) => {
      const withV = titled.filter((_, i) => s.has(i));
      const withoutV = titled.filter((_, i) => !s.has(i));
      const mo = med(withoutV);
      return { g, s, ratio: mo > 0 ? med(withV) / mo : 0, withMed: med(withV), withoutMed: mo };
    })
    .filter((c) => c.ratio > 0);
}

/** Lấy tối đa `max` cụm đầu danh sách mà các video của chúng không trùng quá 60% với cụm đã chọn (tránh "review" và "review iphone" chiếm hai chỗ). */
export function pickDistinct(list: TopicCandidate[], max: number): TopicCandidate[] {
  const chosen: TopicCandidate[] = [];
  for (const c of list) {
    if (chosen.length >= max) break;
    if (chosen.every((x) => jaccard(x.s, c.s) < 0.6)) chosen.push(c);
  }
  return chosen;
}

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Đọc các dòng của nguồn video thành danh sách video (mới nhất trước). Dòng không có ngày đăng hoặc lượt xem bị bỏ. */
export function parseVideos(ctx: Ctx): Vid[] {
  const { col, rows, today } = ctx;
  const vids: Vid[] = [];
  for (const r of rows) {
    const date = dayOf(r[col.ngay_dang!]);
    const views = num(r[col.luot_xem!]);
    if (!date || views === null) continue;
    const likes = col.luot_thich ? num(r[col.luot_thich]) : null;
    const comments = col.binh_luan ? num(r[col.binh_luan]) : null;
    const dur = col.thoi_luong ? num(r[col.thoi_luong]) : null;
    vids.push({
      title: (str(r[col.tieu_de!]) ?? "").slice(0, 200),
      date,
      views,
      likes,
      comments,
      dur: dur !== null && dur > 0 ? dur : null,
      subs: col.nguoi_dang_ky_moi ? num(r[col.nguoi_dang_ky_moi]) : null,
      age: Math.max(0, daysBetween(date, today)),
      er: likes !== null && views > 0 ? (likes + (comments ?? 0)) / views : null,
    });
  }
  vids.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return vids;
}

/**
 * Phân tích danh sách video của một kênh YouTube (một dòng một video). Mọi so sánh dùng TRUNG VỊ lượt xem và chỉ các video đã đủ
 * `MATURE_DAYS` ngày, chỉ nêu nhận định khi mỗi nhóm so sánh có đủ video (ngưỡng ghi ngay tại từng phép).
 */
export function analyzeVideos(ctx: Ctx): InsightReport {
  const { today } = ctx;
  const vids = parseVideos(ctx);
  const report: InsightReport = { profile: "youtube", asOf: ctx.dataMax, tiles: [], insights: [], blocks: [], notes: [] };
  if (vids.length === 0) return report;

  const mature = vids.filter((v) => v.age >= MATURE_DAYS);
  const pool = mature.filter((v) => v.age <= POOL_DAYS);
  const withTitle = (xs: Vid[]) => xs.filter((v) => v.title);
  const medViews = (xs: Vid[]) => median(xs.map((v) => v.views));
  if (mature.length < MIN_MATURE) report.notes.push({ kind: "few_videos", params: { videos: vids.length, mature: mature.length, need: MIN_MATURE } });

  // Mức "bình thường" của kênh: trung vị lượt xem video đã chín trong 1 năm.
  const yearMature = mature.filter((v) => v.age <= 365);
  const base = mature.length >= MIN_MATURE && yearMature.length >= 5 ? medViews(yearMature) : 0;
  const index = (v: Vid) => (base > 0 ? v.views / base : 0);
  const item = (v: Vid): VideoItem => ({ title: v.title, date: v.date, views: v.views, index: r1(index(v)), er: v.er === null ? null : Math.round(v.er * 10000) / 10000 });

  // ----- Thẻ số liệu -----
  const last10 = mature.slice(0, 10);
  const prev10 = mature.slice(10, 20);
  const erVals = (xs: Vid[]) => xs.filter((v) => v.er !== null && v.views >= 1000).map((v) => v.er as number);
  const tiles: Tile[] = [
    { key: "yt_videos", value: vids.length },
    { key: "yt_videos90", value: vids.filter((v) => v.age <= 90).length, prev: vids.filter((v) => v.age > 90 && v.age <= 180).length, days: 90 },
    { key: "yt_total_views", value: sum(vids.map((v) => v.views)) },
  ];
  if (last10.length >= 5) tiles.push({ key: "yt_median_views", value: medViews(last10), prev: prev10.length >= 5 ? medViews(prev10) : null });
  if (erVals(pool).length >= 5) tiles.push({ key: "yt_er", value: median(erVals(pool)), ratio: true });
  report.tiles = tiles;

  const out: Insight[] = [];
  const add = (i: Omit<Insight, "id"> & { id?: string }) => out.push({ ...i, id: i.id ?? `${i.kind}${i.subject ? `:${i.subject.toLowerCase().slice(0, 40)}` : ""}` });

  // ----- Xu hướng: 5 video đã chín gần nhất so với 10 video trước đó -----
  if (mature.length >= MIN_MATURE) {
    const recent = mature.slice(0, 5);
    const prior = mature.slice(5, 15);
    if (prior.length >= 3 && medViews(prior) > 0) {
      const ratio = medViews(recent) / medViews(prior);
      const dev = Math.abs(Math.log(ratio));
      add({ kind: "yt_trend", theme: "trend", tone: ratio >= 1.25 ? "good" : ratio <= 0.75 ? "warn" : "info", score: Math.min(100, 70 + dev * 40), params: { recent: Math.round(medViews(recent)), prior: Math.round(medViews(prior)), ratio: r2(ratio), nRecent: recent.length, nPrior: prior.length } });
    }
  }

  // ----- Video "trúng": gấp ≥ 2 lần mức bình thường -----
  if (base > 0) {
    const ranked = yearMature.filter((v) => v.title).sort((a, b) => b.views - a.views);
    const best = ranked[0];
    if (best && index(best) >= 2) {
      add({ kind: "yt_hit", theme: "content", tone: "good", score: 66 + Math.min(14, index(best)), subject: best.title, params: { views: best.views, index: r1(index(best)), base: Math.round(base), daysAgo: best.age } });
    }
    report.blocks.push({ type: "videos", key: "top", items: ranked.slice(0, 5).map(item) });
  }

  // ----- Phụ thuộc vào vài video -----
  if (yearMature.length >= 10) {
    const sorted = yearMature.map((v) => v.views).sort((a, b) => b - a);
    const topN = Math.ceil(sorted.length * 0.2);
    const total = sum(sorted);
    const share = total > 0 ? sum(sorted.slice(0, topN)) / total : 0;
    if (share >= 0.7) add({ kind: "yt_concentration", theme: "content", tone: "warn", score: 52 + (share - 0.7) * 60, params: { share: r2(share), topN, n: sorted.length } });
  }

  // ----- Độ dài video -----
  if (pool.length >= 12) {
    const byBucket = groupBy(pool.filter((v) => v.dur !== null), (v) => durationBucket(v.dur as number));
    const eligible = [...byBucket.entries()].filter(([, xs]) => xs.length >= 3);
    if (eligible.length >= 2) {
      const best = eligible.map(([k, xs]) => ({ k, xs, med: medViews(xs) })).sort((a, b) => b.med - a.med)[0]!;
      const rest = pool.filter((v) => v.dur !== null && durationBucket(v.dur) !== best.k);
      const restMed = medViews(rest);
      const ratio = restMed > 0 ? best.med / restMed : 0;
      if (ratio >= 1.3) {
        add({ kind: "yt_duration", theme: "content", tone: "good", score: 60 + Math.min(18, (ratio - 1.3) * 20), params: { bucket: best.k, median: Math.round(best.med), restMedian: Math.round(restMed), ratio: r2(ratio), n: best.xs.length, share: r2(best.xs.length / pool.filter((v) => v.dur !== null).length) } });
      }
      report.blocks.push({ type: "hbars", key: "duration", baseline: medViews(pool), rows: DURATION_BUCKETS.filter((b) => byBucket.has(b.key)).map((b) => ({ key: b.key, value: Math.round(medViews(byBucket.get(b.key)!)), n: byBucket.get(b.key)!.length, best: b.key === best.k && ratio >= 1.3 })) });
    }
  }

  // ----- Thứ đăng -----
  if (pool.length >= 16) {
    const byDay = groupBy(pool, (v) => weekdayOf(v.date));
    const eligible = [...byDay.entries()].filter(([, xs]) => xs.length >= 3);
    if (eligible.length >= 3) {
      const best = eligible.map(([d, xs]) => ({ d, xs, med: medViews(xs) })).sort((a, b) => b.med - a.med)[0]!;
      const rest = pool.filter((v) => weekdayOf(v.date) !== best.d);
      const ratio = medViews(rest) > 0 ? best.med / medViews(rest) : 0;
      if (ratio >= 1.3) add({ kind: "yt_weekday", theme: "timing", tone: "info", score: 50 + Math.min(14, (ratio - 1.3) * 15), params: { weekday: best.d, median: Math.round(best.med), restMedian: Math.round(medViews(rest)), ratio: r2(ratio), n: best.xs.length } });
      report.blocks.push({ type: "hbars", key: "weekday_videos", baseline: medViews(pool), rows: [...byDay.entries()].sort((a, b) => a[0] - b[0]).filter(([, xs]) => xs.length >= 2).map(([d, xs]) => ({ key: String(d), value: Math.round(medViews(xs)), n: xs.length, best: d === best.d && ratio >= 1.3 })) });
    }
  }

  // ----- Nhịp đăng -----
  {
    const last90 = vids.filter((v) => v.age <= 90).length;
    const prev90 = vids.filter((v) => v.age > 90 && v.age <= 180).length;
    if (prev90 >= 3 && last90 <= prev90 * 0.6) add({ kind: "yt_cadence", theme: "timing", tone: "warn", score: 64 + Math.min(10, (1 - last90 / prev90) * 12), params: { last90, prev90, dir: "down" } });
    else if (prev90 >= 3 && last90 >= prev90 * 1.4) add({ kind: "yt_cadence", theme: "timing", tone: "info", score: 40, params: { last90, prev90, dir: "up" } });
    const dates = vids.filter((v) => v.age <= 180).map((v) => v.date).sort();
    const gaps = dates.slice(1).map((d, i) => ({ days: daysBetween(dates[i]!, d), from: dates[i]!, to: d }));
    if (gaps.length >= 4) {
      const med = median(gaps.map((g) => g.days));
      const worst = gaps.reduce((a, b) => (b.days > a.days ? b : a));
      if (worst.days >= 21 && med > 0 && worst.days >= med * 3) add({ kind: "yt_gap", theme: "timing", tone: "warn", score: 48, params: { gap: worst.days, median: r1(med), from: worst.from, to: worst.to } });
    }
  }

  // ----- Tương tác -----
  {
    const withEr = pool.filter((v) => v.er !== null && v.views >= 1000 && v.title);
    if (withEr.length >= 8) {
      const medEr = median(withEr.map((v) => v.er as number));
      const top = [...withEr].sort((a, b) => (b.er as number) - (a.er as number))[0]!;
      if (medEr > 0 && (top.er as number) >= medEr * 1.5) add({ kind: "yt_engaged", theme: "engagement", tone: "good", score: 44, subject: top.title, params: { er: Math.round((top.er as number) * 10000) / 10000, medianEr: Math.round(medEr * 10000) / 10000, views: top.views } });
      const hot = withEr.filter((v) => v.age <= 180 && base > 0 && index(v) >= 1.5 && (v.er as number) <= medEr * 0.5).sort((a, b) => b.views - a.views)[0];
      if (hot) add({ kind: "yt_low_engagement", theme: "engagement", tone: "warn", score: 46, subject: hot.title, params: { er: Math.round((hot.er as number) * 10000) / 10000, medianEr: Math.round(medEr * 10000) / 10000, views: hot.views, index: r1(index(hot)) } });
    }
    const withSubs = pool.filter((v) => v.subs !== null && v.views >= 1000 && v.title);
    if (withSubs.length >= 8) {
      const perK = (v: Vid) => ((v.subs as number) / v.views) * 1000;
      const med = median(withSubs.map(perK));
      const top = [...withSubs].sort((a, b) => perK(b) - perK(a))[0]!;
      if (med > 0 && perK(top) >= med * 1.5) add({ kind: "yt_subs", theme: "engagement", tone: "good", score: 47, subject: top.title, params: { perK: r1(perK(top)), medianPerK: r1(med), views: top.views } });
    }
  }

  // ----- Kiểu tiêu đề -----
  if (pool.length >= 16) {
    const found: Insight[] = [];
    for (const f of TITLE_FEATURES) {
      const withF = withTitle(pool).filter((v) => f.test(v.title));
      const without = withTitle(pool).filter((v) => !f.test(v.title));
      if (withF.length < 4 || without.length < 4 || medViews(without) <= 0) continue;
      const ratio = medViews(withF) / medViews(without);
      if (ratio >= 1.4 || ratio <= 0.7) {
        found.push({ id: `yt_title:${f.key}`, kind: "yt_title", theme: "content", tone: ratio >= 1 ? "good" : "info", score: 52 + Math.min(10, Math.abs(Math.log(ratio)) * 12), params: { feature: f.key, withMedian: Math.round(medViews(withF)), withoutMedian: Math.round(medViews(without)), ratio: r2(ratio), nWith: withF.length, nWithout: without.length } });
      }
    }
    found.sort((a, b) => Math.abs(Math.log(b.params.ratio as number)) - Math.abs(Math.log(a.params.ratio as number)));
    out.push(...found.slice(0, 2));
  }

  // ----- Chủ đề (cụm từ hay gặp trong tiêu đề) -----
  if (pool.length >= 15) {
    const titled = withTitle(pool);
    const cands = topicCandidates(titled, 4);
    const pick = (list: TopicCandidate[], max: number) => pickDistinct(list, max);
    const ups = pick(cands.filter((c) => c.ratio >= 1.5).sort((a, b) => b.ratio - a.ratio || b.s.size - a.s.size), 2);
    const downs = pick(cands.filter((c) => c.ratio <= 0.6).sort((a, b) => a.ratio - b.ratio || b.s.size - a.s.size), 1);
    for (const c of [...ups, ...downs]) {
      add({ kind: "yt_topic", theme: "content", tone: c.ratio >= 1 ? "good" : "info", score: 58 + Math.min(10, Math.abs(Math.log(c.ratio)) * 12), subject: c.g, params: { withMedian: Math.round(c.withMed), withoutMedian: Math.round(c.withoutMed), ratio: r2(c.ratio), n: c.s.size, dir: c.ratio >= 1 ? "up" : "down" } });
    }
  }

  // ----- Video gần đây dưới mức của video cũ -----
  {
    const recent = mature.filter((v) => v.age <= 120);
    const hist = mature.filter((v) => v.age > 120 && v.age <= POOL_DAYS);
    if (recent.length >= 5 && hist.length >= MIN_MATURE) {
      const hm = medViews(hist);
      const weak = recent.filter((v) => v.views <= hm * 0.4);
      if (hm > 0 && weak.length >= 3 && weak.length / recent.length >= 0.4) {
        add({ kind: "yt_weak", theme: "trend", tone: "warn", score: 72, params: { weak: weak.length, n: recent.length, histMedian: Math.round(hm) } });
        report.blocks.push({ type: "videos", key: "weak", items: weak.filter((v) => v.title).sort((a, b) => a.views - b.views).slice(0, 5).map((v) => ({ ...item(v), index: r1(v.views / hm) })) });
      }
    }
  }

  // ----- Biểu đồ: 20 video gần nhất -----
  const recent20 = vids.slice(0, 20).reverse();
  if (recent20.length >= 5 && base > 0) report.blocks.unshift({ type: "bars", key: "recent_videos", baseline: Math.round(base), points: recent20.map((v) => ({ label: dm(v.date), value: v.views, young: v.age < MATURE_DAYS })) });

  report.insights = out.sort((a, b) => b.score - a.score);
  return report;
}
