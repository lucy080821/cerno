import { normalizeText } from "@dashboard/schema";
import { median, r1, r2, weekdayOf } from "./stats";
import { durationBucket, MATURE_DAYS, MIN_MATURE, ngramsOf, pickDistinct, TITLE_FEATURES, topicCandidates, type Vid } from "./video";

/**
 * Phân tích SÂU từng video, từ khoá trong tiêu đề và các yếu tố liên quan (độ dài, thứ đăng, kiểu tiêu đề), để Hỏi AI có số liệu
 * đã chuẩn hoá thay vì tự tính hay tự đoán từ danh sách tên video. Hàm thuần, không gọi mạng. Cùng quy tắc với trang Phân tích kênh:
 * so sánh TRUNG VỊ, chỉ video đã đăng từ `MATURE_DAYS` ngày (video mới chưa kịp tích lũy lượt xem nên không đem so), và luôn kèm số video
 * của từng nhóm để người đọc biết mẫu nhỏ hay lớn.
 */

const POOL_DAYS = 730;

export interface Prepared {
  vids: Vid[];
  /** Video đã đăng đủ ngày để so sánh. */
  mature: Vid[];
  /** Video đã chín trong tối đa 2 năm: tập dùng cho từ khoá và các yếu tố. */
  pool: Vid[];
  /** Mức "bình thường": trung vị lượt xem video đã chín trong 1 năm; 0 khi chưa đủ video. */
  base: number;
  /** Trung vị tỷ lệ tương tác / người đăng ký trên 1.000 lượt xem của các video đủ lượt xem để tin được (null khi chưa đủ). */
  medianEr: number | null;
  medianSubsPerK: number | null;
}

export function prepare(vids: Vid[]): Prepared {
  const mature = vids.filter((v) => v.age >= MATURE_DAYS);
  const year = mature.filter((v) => v.age <= 365);
  const base = mature.length >= MIN_MATURE && year.length >= 5 ? median(year.map((v) => v.views)) : 0;
  const pool = mature.filter((v) => v.age <= POOL_DAYS);
  const er = pool.filter((v) => v.er !== null && v.views >= 1000).map((v) => v.er as number);
  const sk = pool.filter((v) => v.subs !== null && v.views >= 1000).map((v) => ((v.subs as number) / v.views) * 1000);
  return { vids, mature, pool, base, medianEr: er.length >= 5 ? median(er) : null, medianSubsPerK: sk.length >= 5 ? median(sk) : null };
}

export interface VideoRow {
  title: string;
  date: string;
  ageDays: number;
  views: number;
  /** Lượt xem / mức bình thường của kênh; null với video chưa đủ ngày hoặc khi chưa có mức bình thường. */
  vsNormal: number | null;
  /** Thứ hạng lượt xem trong các video đã chín (1 = cao nhất); null với video chưa chín. */
  rank: number | null;
  engagementPct: number | null;
  subsPerK: number | null;
  durationSec: number | null;
  durationGroup: string | null;
  weekday: number;
  young: boolean;
}

export function toRow(p: Prepared, v: Vid): VideoRow {
  const young = v.age < MATURE_DAYS;
  const better = young ? 0 : p.mature.filter((x) => x.views > v.views).length;
  return {
    title: v.title,
    date: v.date,
    ageDays: v.age,
    views: v.views,
    vsNormal: !young && p.base > 0 ? r1(v.views / p.base) : null,
    rank: young ? null : better + 1,
    engagementPct: v.er === null ? null : r2(v.er * 100),
    subsPerK: v.subs !== null && v.views > 0 ? r1((v.subs / v.views) * 1000) : null,
    durationSec: v.dur,
    durationGroup: v.dur === null ? null : durationBucket(v.dur),
    weekday: weekdayOf(v.date),
    young,
  };
}

export type VideoSort = "views_desc" | "views_asc" | "vs_normal_desc" | "vs_normal_asc" | "engagement_desc" | "subs_desc" | "recent";

const SORTS: Record<VideoSort, (a: VideoRow, b: VideoRow) => number> = {
  views_desc: (a, b) => b.views - a.views,
  views_asc: (a, b) => a.views - b.views,
  vs_normal_desc: (a, b) => (b.vsNormal ?? -1) - (a.vsNormal ?? -1),
  vs_normal_asc: (a, b) => (a.vsNormal ?? Infinity) - (b.vsNormal ?? Infinity),
  engagement_desc: (a, b) => (b.engagementPct ?? -1) - (a.engagementPct ?? -1),
  subs_desc: (a, b) => (b.subsPerK ?? -1) - (a.subsPerK ?? -1),
  recent: (a, b) => a.ageDays - b.ageDays,
};

export interface VideoListOpts {
  sort: VideoSort;
  limit: number;
  /** Gồm cả video chưa đủ ngày (mặc định không: lượt xem chưa chín nên so sánh sẽ sai). */
  includeYoung?: boolean;
  /** Chỉ video có từ/cụm này trong tiêu đề (không phân biệt hoa thường và dấu). */
  keyword?: string;
}

/** Bảng từng video theo cách sắp xếp, kèm chỉ số đã chuẩn hoá. Video đã chín luôn có `rank` và `vsNormal`. */
export function videoList(p: Prepared, o: VideoListOpts): { matched: number; rows: VideoRow[] } {
  const kw = o.keyword ? normalizeText(o.keyword) : "";
  const src = p.vids.filter((v) => (o.includeYoung || v.age >= MATURE_DAYS) && v.title && (!kw || normalizeText(v.title).includes(kw)));
  const rows = src.map((v) => toRow(p, v)).sort(SORTS[o.sort]);
  return { matched: rows.length, rows: rows.slice(0, o.limit) };
}

export interface KeywordRow {
  keyword: string;
  videos: number;
  medianViewsWith: number;
  medianViewsWithout: number;
  /** Trung vị khi có cụm / khi không có: > 1 là hiệu quả hơn. */
  lift: number;
  examples: string[];
}

/** Cụm từ trong tiêu đề hiệu quả nhất và kém nhất (mỗi nhóm bỏ bớt cụm có cùng các video). Cần ≥ 15 video đã chín có tiêu đề. */
export function keywordTable(p: Prepared, o: { minVideos: number; limit: number }): { videosAnalysed: number; medianViews: number; top: KeywordRow[]; bottom: KeywordRow[] } {
  const titled = p.pool.filter((v) => v.title);
  const base = { videosAnalysed: titled.length, medianViews: Math.round(median(titled.map((v) => v.views))) };
  if (titled.length < 15) return { ...base, top: [], bottom: [] };
  const cands = topicCandidates(titled, o.minVideos);
  const row = (c: (typeof cands)[number]): KeywordRow => ({
    keyword: c.g,
    videos: c.s.size,
    medianViewsWith: Math.round(c.withMed),
    medianViewsWithout: Math.round(c.withoutMed),
    lift: r2(c.ratio),
    examples: titled.filter((_, i) => c.s.has(i)).sort((a, b) => b.views - a.views).slice(0, 2).map((v) => v.title.slice(0, 80)),
  });
  const top = pickDistinct(cands.filter((c) => c.ratio > 1).sort((a, b) => b.ratio - a.ratio || b.s.size - a.s.size), o.limit).map(row);
  const bottom = pickDistinct(cands.filter((c) => c.ratio < 1).sort((a, b) => a.ratio - b.ratio || b.s.size - a.s.size), o.limit).map(row);
  return { ...base, top, bottom };
}

export interface FactorRow {
  group: string;
  videos: number;
  medianViews: number;
  /** Trung vị của nhóm / trung vị của các video còn lại. */
  vsRest: number | null;
  /** Từ 3 video trở lên mới đáng tin; dưới đó chỉ là gợi ý. */
  reliable: boolean;
}

const factor = (group: string, inGroup: Vid[], rest: Vid[]): FactorRow => {
  const m = median(inGroup.map((v) => v.views));
  const rm = median(rest.map((v) => v.views));
  return { group, videos: inGroup.length, medianViews: Math.round(m), vsRest: rest.length >= 3 && rm > 0 ? r2(m / rm) : null, reliable: inGroup.length >= 3 && rest.length >= 3 };
};

/** So sánh theo từng yếu tố: độ dài, thứ đăng, kiểu tiêu đề. Mỗi dòng là một nhóm và trung vị lượt xem của nhóm so với phần còn lại. */
export function factorTable(p: Prepared): { videosAnalysed: number; medianViews: number; duration: FactorRow[]; weekday: FactorRow[]; titleFeatures: FactorRow[] } {
  const pool = p.pool;
  const inBucket = (key: string) => pool.filter((v) => v.dur !== null && durationBucket(v.dur) === key);
  const durKeys = [...new Set(pool.filter((v) => v.dur !== null).map((v) => durationBucket(v.dur as number)))];
  const duration = durKeys.map((k) => factor(k, inBucket(k), pool.filter((v) => v.dur !== null && durationBucket(v.dur) !== k)));
  const days = [...new Set(pool.map((v) => weekdayOf(v.date)))].sort((a, b) => a - b);
  const weekday = days.map((d) => factor(String(d), pool.filter((v) => weekdayOf(v.date) === d), pool.filter((v) => weekdayOf(v.date) !== d)));
  const titled = pool.filter((v) => v.title);
  const titleFeatures = TITLE_FEATURES.map((f) => factor(f.key, titled.filter((v) => f.test(v.title)), titled.filter((v) => !f.test(v.title)))).filter((r) => r.videos > 0);
  return { videosAnalysed: pool.length, medianViews: Math.round(median(pool.map((v) => v.views))), duration, weekday, titleFeatures };
}

export type DetailResult =
  | { found: false; candidates: string[] }
  | {
      found: true;
      video: VideoRow;
      matureVideos: number;
      normalViews: number;
      engagementVsMedian: number | null;
      subsVsMedian: number | null;
      keywords: { keyword: string; videos: number; lift: number }[];
      similar: { title: string; date: string; views: number; vsNormal: number | null; sharedKeywords: string[] }[];
    };

/** Một video cụ thể: vị trí so với cả kênh, tương tác/đăng ký so với mức thường, các từ khoá trong tiêu đề và các video giống nó nhất. */
export function videoDetail(p: Prepared, query: string): DetailResult {
  const q = normalizeText(query);
  const hits = p.vids.filter((v) => v.title && normalizeText(v.title).includes(q));
  if (hits.length === 0) return { found: false, candidates: [] };
  // Khớp đúng nguyên tiêu đề thì ưu tiên; nhiều video khớp một phần thì trả danh sách để chọn lại.
  const exact = hits.filter((v) => normalizeText(v.title) === q);
  if (exact.length !== 1 && hits.length > 1) return { found: false, candidates: hits.slice(0, 6).map((v) => v.title.slice(0, 100)) };
  const v = exact[0] ?? hits[0]!;
  const row = toRow(p, v);
  const titled = p.pool.filter((x) => x.title);
  const mine = ngramsOf(v.title);
  const lifts = new Map(topicCandidates(titled, 3).map((c) => [c.g, c]));
  const keywords = [...mine].flatMap((g) => (lifts.has(g) ? [{ keyword: g, videos: lifts.get(g)!.s.size, lift: r2(lifts.get(g)!.ratio) }] : [])).sort((a, b) => b.lift - a.lift).slice(0, 6);
  const similar = titled
    .filter((x) => x !== v)
    .map((x) => ({ x, shared: [...ngramsOf(x.title)].filter((g) => mine.has(g)) }))
    .filter((c) => c.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length || b.x.views - a.x.views)
    .slice(0, 3)
    .map(({ x, shared }) => ({ title: x.title.slice(0, 80), date: x.date, views: x.views, vsNormal: p.base > 0 ? r1(x.views / p.base) : null, sharedKeywords: shared.slice(0, 3) }));
  return {
    found: true,
    video: row,
    matureVideos: p.mature.length,
    normalViews: Math.round(p.base),
    engagementVsMedian: p.medianEr && v.er !== null ? r2(v.er / p.medianEr) : null,
    subsVsMedian: p.medianSubsPerK && v.subs !== null && v.views > 0 ? r2(((v.subs / v.views) * 1000) / p.medianSubsPerK) : null,
    keywords,
    similar,
  };
}
