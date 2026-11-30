import { addDays, capPerKind, daysBetween, dayOf, num, slug, str, sumBy, weeks } from "./helpers";
import type { Ctx, VTodo } from "./types";

export const MIN_REACH = 1000;
export const REACH_DROP = 0.7;
export const ENGAGEMENT_DROP = 0.8;

/** Mạng xã hội theo ngày và nền tảng: mất người theo dõi, tiếp cận và tương tác giảm, không đăng bài. */
export function detectSocial(ctx: Ctx): VTodo[] {
  const { col, rows, dataMax } = ctx;
  const date = col.ngay!;
  const platCol = col.nen_tang!;
  const keyOf = (r: (typeof rows)[number]) => str(r[platCol]);
  const roles = [col.tiep_can, col.tuong_tac, col.nguoi_theo_doi_moi, col.bai_viet];
  // 0 tiếp cận, 1 tương tác, 2 người theo dõi mới, 3 số bài.
  const { cur, prev } = weeks(dataMax);
  const c = sumBy(rows, date, cur, keyOf, roles);
  const p = sumBy(rows, date, prev, keyOf, roles);
  const out: VTodo[] = [];
  const id = (k: string, s: string) => `${ctx.vertical}:${k}:${slug(s)}`;
  for (const [plat, v] of [...c.entries()].sort((a, b) => b[1][0] - a[1][0])) {
    const pv = p.get(plat);
    if (col.nguoi_theo_doi_moi && v[2] < 0) {
      out.push({ id: id("so_followers_loss", plat), vertical: "social", kind: "so_followers_loss", priority: "high", subject: plat, params: { delta: v[2] }, href: "/dashboards" });
    }
    if (pv && col.tiep_can && v[0] >= MIN_REACH && pv[0] >= MIN_REACH && v[0] <= pv[0] * REACH_DROP) {
      out.push({ id: id("so_reach_drop", plat), vertical: "social", kind: "so_reach_drop", priority: "medium", subject: plat, params: { reach: v[0], prevReach: pv[0], pct: (1 - v[0] / pv[0]) * 100 }, href: "/dashboards" });
    }
    if (pv && col.tiep_can && col.tuong_tac && v[0] >= MIN_REACH && pv[0] >= MIN_REACH && pv[1] > 0) {
      const rate = v[1] / v[0];
      const prevRate = pv[1] / pv[0];
      if (rate <= prevRate * ENGAGEMENT_DROP) {
        out.push({ id: id("so_engagement_drop", plat), vertical: "social", kind: "so_engagement_drop", priority: "medium", subject: plat, params: { rate, prevRate }, href: "/dashboards" });
      }
    }
    if (pv && col.bai_viet && pv[3] > 0 && v[3] === 0) {
      out.push({ id: id("so_no_posts", plat), vertical: "social", kind: "so_no_posts", priority: "medium", subject: plat, params: { prevPosts: pv[3] }, href: "/dashboards" });
    }
  }
  const rank = { data: 0, high: 1, medium: 2, low: 3 } as const;
  return capPerKind(out.sort((a, b) => rank[a.priority] - rank[b.priority]));
}

export const MIN_VIDEOS = 8;
export const NO_UPLOAD_DAYS = 14;

/** YouTube: danh sách video (một dòng một video). Không đăng video lâu, video mới thấp hơn trung vị, video tốt nhất để nhân bản. */
export function detectYoutube(ctx: Ctx): VTodo[] {
  const { col, rows, today } = ctx;
  const titleCol = col.tieu_de!;
  const dateCol = col.ngay_dang!;
  const viewsCol = col.luot_xem!;
  const vids = rows
    .map((r) => ({ title: str(r[titleCol]) ?? "", date: dayOf(r[dateCol]), views: num(r[viewsCol]) }))
    .filter((v): v is { title: string; date: string; views: number } => v.date !== null && v.views !== null)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const out: VTodo[] = [];
  if (vids.length === 0) return out;
  const idOf = (k: string, s = "") => `${ctx.vertical}:${k}:${slug(s) || "kenh"}`;
  const since = daysBetween(vids[0].date, today);
  if (since >= NO_UPLOAD_DAYS) {
    out.push({ id: idOf("yt_no_upload"), vertical: "social", kind: "yt_no_upload", priority: "medium", params: { days: since, date: vids[0].date }, href: "/dashboards" });
  }
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  if (vids.length >= MIN_VIDEOS) {
    const recent = median(vids.slice(0, 3).map((v) => v.views));
    const base = median(vids.slice(3, 13).map((v) => v.views));
    if (base > 0 && recent < base * 0.5) {
      out.push({ id: idOf("yt_underperform"), vertical: "social", kind: "yt_underperform", priority: "medium", params: { recent, baseline: base }, href: "/dashboards" });
    }
  }
  const since90 = addDays(vids[0].date, -90);
  const best = vids.filter((v) => v.date >= since90 && v.title).sort((a, b) => b.views - a.views)[0];
  if (best && best.views > 0 && vids.length >= 3) {
    out.push({ id: idOf("yt_best", best.title), vertical: "social", kind: "yt_best", priority: "low", subject: best.title, params: { views: best.views }, href: "/dashboards" });
  }
  return out;
}
