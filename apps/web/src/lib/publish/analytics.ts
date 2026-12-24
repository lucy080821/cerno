import type { Platform, PostItem } from "./types";

/**
 * Số liệu trang Phân tích của khách (thuần, có test). Cùng cách tính với báo cáo "Chất lượng đăng bài" của admin (`lib/admin/reports.ts`),
 * nhưng chỉ trên bài của workspace đang xem. Lượt xem là TỔNG tới lần cập nhật gần nhất của bài, xếp theo ngày bài lên
 * (nền tảng không trả lượt xem theo từng ngày); bài chưa có số thì bỏ qua, không coi là 0.
 */
export const ANALYTICS_DAYS = [7, 30, 90, 180, 365] as const;
export type AnalyticsDays = (typeof ANALYTICS_DAYS)[number];

const DAY = 86400_000;
const VN = 7 * 3600_000;

type P = Pick<PostItem, "id" | "platform" | "status" | "scheduledAt" | "publishedAt" | "attempts" | "lastError" | "stats">;

export interface Totals {
  posts: number;
  /** Số bài đã có lượt xem. */
  measured: number;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  avgViews: number | null;
  /** % (thích + bình luận + chia sẻ) trên lượt xem, chỉ tính bài có lượt xem. */
  engagement: number | null;
}

const ms = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);
const sum = (posts: P[], k: "views" | "likes" | "comments" | "shares") => {
  const v = posts.map((p) => p.stats?.[k]).filter((x): x is number => typeof x === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};
export function median(v: number[]): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Tỉ lệ tương tác của một nhóm bài (hoặc một bài). */
export function engagementOf(posts: P[]): number | null {
  const seen = posts.filter((p) => typeof p.stats?.views === "number");
  const acts = (sum(seen, "likes") ?? 0) + (sum(seen, "comments") ?? 0) + (sum(seen, "shares") ?? 0);
  return pct(acts, sum(seen, "views") ?? 0);
}

function totals(posts: P[]): Totals {
  const measured = posts.filter((p) => typeof p.stats?.views === "number").length;
  const views = sum(posts, "views");
  return {
    posts: posts.length, measured, views, likes: sum(posts, "likes"), comments: sum(posts, "comments"), shares: sum(posts, "shares"),
    avgViews: views === null ? null : views / measured, engagement: engagementOf(posts),
  };
}

export function analyze<T extends P>(all: T[], days: number, now: number) {
  const since = now - days * DAY;
  // Bài lỗi chưa có giờ lên nên xếp theo giờ hẹn.
  const at = (p: P) => ms(p.status === "published" ? p.publishedAt : p.scheduledAt);
  const inRange = all.filter((p) => at(p) >= since && at(p) <= now);
  const done = inRange.filter((p) => p.status === "published");
  const failed = inRange.filter((p) => p.status === "failed");

  // Mốc biểu đồ theo giờ VN: tới 30 ngày thì theo ngày, dài hơn thì theo tuần (bắt đầu thứ Hai).
  const step = days <= 30 ? 1 : 7;
  const bucket = (t: number) => {
    const d = Math.floor((t + VN) / DAY); // ngày 0 = thứ Năm 01/01/1970
    return step === 1 ? d : d - ((d + 3) % 7);
  };
  const timeline: { date: string; published: number; failed: number; views: number }[] = [];
  const index = new Map<number, (typeof timeline)[number]>();
  for (let b = bucket(since); b <= bucket(now); b += step) {
    const row = { date: new Date(b * DAY).toISOString().slice(0, 10), published: 0, failed: 0, views: 0 };
    timeline.push(row);
    index.set(b, row);
  }
  for (const p of done) {
    const row = index.get(bucket(at(p)))!;
    row.published++;
    row.views += p.stats?.views ?? 0;
  }
  for (const p of failed) index.get(bucket(at(p)))!.failed++;

  const platforms = [...new Set([...done, ...failed].map((p) => p.platform))]
    .map((platform: Platform) => {
      const d = done.filter((p) => p.platform === platform);
      const f = failed.filter((p) => p.platform === platform);
      return { platform, ...totals(d), failed: f.length, successRate: pct(d.length, d.length + f.length), retried: [...d, ...f].filter((p) => p.attempts > 1).length };
    })
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || b.posts - a.posts);

  const hours = Array.from({ length: 8 }, (_, h) => {
    const v = done.filter((p) => typeof p.stats?.views === "number" && Math.floor(new Date(at(p) + VN).getUTCHours() / 3) === h).map((p) => p.stats!.views!);
    const hh = (n: number) => String(n).padStart(2, "0");
    return { hours: `${hh(h * 3)}:00 - ${hh(h * 3 + 2)}:59`, posts: v.length, median: median(v), avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
  }).filter((h) => h.posts);

  const errors = new Map<string, { platform: Platform; error: string; posts: number; last: string }>();
  for (const p of failed) {
    const error = p.lastError ?? "";
    const e = errors.get(`${p.platform}|${error}`);
    if (!e) errors.set(`${p.platform}|${error}`, { platform: p.platform, error, posts: 1, last: p.scheduledAt! });
    else {
      e.posts++;
      if (ms(p.scheduledAt) > ms(e.last)) e.last = p.scheduledAt!;
    }
  }

  return {
    totals: totals(done),
    prevPosts: all.filter((p) => p.status === "published" && at(p) >= since - days * DAY && at(p) < since).length,
    failed: failed.length,
    successRate: pct(done.length, done.length + failed.length),
    medianDelay: median(done.filter((p) => p.scheduledAt).map((p) => Math.max(0, at(p) - ms(p.scheduledAt)) / 60_000)),
    overdue: all.filter((p) => p.status === "scheduled" && ms(p.scheduledAt) < now - 3600_000).length,
    timeline,
    platforms,
    top: done.filter((p) => typeof p.stats?.views === "number").sort((a, b) => b.stats!.views! - a.stats!.views!).slice(0, 10),
    hours,
    errors: [...errors.values()].sort((a, b) => b.posts - a.posts).slice(0, 15),
  };
}
