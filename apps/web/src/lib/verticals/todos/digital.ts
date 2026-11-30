import type { Row } from "@dashboard/chart-engine";
import { capPerKind, dayOf, num, slug, str, sumBy, weeks, windowEnding } from "./helpers";
import type { Ctx, VTodo } from "./types";

export const MIN_SESSIONS = 100;
export const TRAFFIC_DROP = 0.8;
export const SEVERE_DROP = 0.6;
export const BOUNCE_UP_POINTS = 5;
export const CONV_DROP = 0.75;
export const MIN_CONV = 10;
export const HIGH_BOUNCE = 75;

const rank = { data: 0, high: 1, medium: 2, low: 3 } as const;

/** Website (GA4): lượt truy cập giảm, tỷ lệ thoát tăng, chuyển đổi giảm, nguồn truy cập tụt, trang thoát cao. */
export function detectWeb(ctx: Ctx): VTodo[] {
  const { col, rows, dataMax } = ctx;
  const date = col.ngay!;
  const sessCol = col.luot_truy_cap!;
  const { cur, prev } = weeks(dataMax);
  const id = (k: string, s = "") => `${ctx.vertical}:${k}:${slug(s) || "web"}`;
  const out: VTodo[] = [];
  const all = () => "all";
  const tc = sumBy(rows, date, cur, all, [sessCol, col.chuyen_doi]).get("all") ?? [0, 0];
  const tp = sumBy(rows, date, prev, all, [sessCol, col.chuyen_doi]).get("all") ?? [0, 0];
  if (tc[0] >= MIN_SESSIONS && tp[0] >= MIN_SESSIONS && tc[0] <= tp[0] * TRAFFIC_DROP) {
    out.push({ id: id("web_traffic_drop"), vertical: "digital", kind: "web_traffic_drop", priority: tc[0] <= tp[0] * SEVERE_DROP ? "high" : "medium", params: { sessions: tc[0], prev: tp[0], pct: (1 - tc[0] / tp[0]) * 100 }, href: "/dashboards" });
  }
  if (col.chuyen_doi && tp[1] >= MIN_CONV && tc[1] <= tp[1] * CONV_DROP) {
    out.push({ id: id("web_conv_drop"), vertical: "digital", kind: "web_conv_drop", priority: "high", params: { conversions: tc[1], prev: tp[1], pct: (1 - tc[1] / tp[1]) * 100 }, href: "/dashboards" });
  }
  if (col.ty_le_thoat) {
    // Tỷ lệ thoát trung bình có trọng số theo lượt truy cập của từng dòng.
    const weighted = (w: { from: string; to: string }) => {
      let s = 0;
      let b = 0;
      for (const r of rows) {
        if (!(dayOf(r[date]) && dayOf(r[date])! >= w.from && dayOf(r[date])! <= w.to)) continue;
        const sess = num(r[sessCol]);
        const bounce = num(r[col.ty_le_thoat!]);
        if (sess === null || bounce === null) continue;
        s += sess;
        b += sess * bounce;
      }
      return s > 0 ? { sessions: s, bounce: b / s } : null;
    };
    const bc = weighted(cur);
    const bp = weighted(prev);
    if (bc && bp && bc.sessions >= MIN_SESSIONS && bp.sessions >= MIN_SESSIONS && bc.bounce - bp.bounce >= BOUNCE_UP_POINTS) {
      out.push({ id: id("web_bounce_up"), vertical: "digital", kind: "web_bounce_up", priority: "medium", params: { bounce: bc.bounce, prevBounce: bp.bounce }, href: "/dashboards" });
    }
  }
  if (col.nguon) {
    const srcOf = (r: Row) => str(r[col.nguon!]);
    const sc = sumBy(rows, date, cur, srcOf, [sessCol]);
    const sp = sumBy(rows, date, prev, srcOf, [sessCol]);
    const prevTotal = [...sp.values()].reduce((s, v) => s + v[0], 0);
    const drops = [...sp.entries()]
      .filter(([k, v]) => v[0] >= Math.max(MIN_SESSIONS, prevTotal * 0.1) && (sc.get(k)?.[0] ?? 0) <= v[0] * 0.7)
      .sort((a, b) => b[1][0] - (sc.get(b[0])?.[0] ?? 0) - (a[1][0] - (sc.get(a[0])?.[0] ?? 0)));
    for (const [k, v] of drops) {
      const now = sc.get(k)?.[0] ?? 0;
      out.push({ id: id("web_source_drop", k), vertical: "digital", kind: "web_source_drop", priority: "medium", subject: k, params: { sessions: now, prev: v[0], pct: (1 - now / v[0]) * 100 }, href: "/dashboards" });
    }
  }
  if (col.trang && col.ty_le_thoat) {
    const w14 = windowEnding(dataMax, 14);
    const pageOf = (r: Row) => str(r[col.trang!]);
    const pages = new Map<string, { s: number; b: number }>();
    let totalS = 0;
    for (const r of rows) {
      const d = dayOf(r[date]);
      if (!d || d < w14.from || d > w14.to) continue;
      const k = pageOf(r);
      const sess = num(r[sessCol]);
      const bounce = num(r[col.ty_le_thoat]);
      if (!k || sess === null) continue;
      totalS += sess;
      if (bounce === null) continue;
      const acc = pages.get(k) ?? { s: 0, b: 0 };
      acc.s += sess;
      acc.b += sess * bounce;
      pages.set(k, acc);
    }
    for (const [k, v] of [...pages.entries()].sort((a, b) => b[1].s - a[1].s)) {
      if (v.s >= Math.max(MIN_SESSIONS, totalS * 0.05) && v.b / v.s >= HIGH_BOUNCE) {
        out.push({ id: id("web_page_bounce", k), vertical: "digital", kind: "web_page_bounce", priority: "medium", subject: k, params: { sessions: v.s, bounce: v.b / v.s }, href: "/dashboards" });
      }
    }
  }
  return capPerKind(out.sort((a, b) => rank[a.priority] - rank[b.priority]));
}

export const MIN_CLICKS = 50;
export const NEAR_PAGE1_MIN = 8;
export const NEAR_PAGE1_MAX = 20;
export const MIN_QUERY_IMPRESSIONS = 100;
export const LOW_CTR_IMPRESSIONS = 500;
export const SEO_LOW_CTR = 0.01;

/** Search Console: lượt nhấp giảm, từ khóa gần trang 1 đáng đẩy, từ khóa hiển thị nhiều mà ít nhấp. */
export function detectSeo(ctx: Ctx): VTodo[] {
  const { col, rows, dataMax } = ctx;
  const date = col.ngay!;
  const { cur, prev } = weeks(dataMax);
  const id = (k: string, s = "") => `${ctx.vertical}:${k}:${slug(s) || "seo"}`;
  const out: VTodo[] = [];
  const all = () => "all";
  const cc = sumBy(rows, date, cur, all, [col.nhap_chuot!]).get("all") ?? [0];
  const cp = sumBy(rows, date, prev, all, [col.nhap_chuot!]).get("all") ?? [0];
  if (cc[0] >= MIN_CLICKS && cp[0] >= MIN_CLICKS && cc[0] <= cp[0] * TRAFFIC_DROP) {
    out.push({ id: id("seo_clicks_drop"), vertical: "digital", kind: "seo_clicks_drop", priority: cc[0] <= cp[0] * SEVERE_DROP ? "high" : "medium", params: { clicks: cc[0], prev: cp[0], pct: (1 - cc[0] / cp[0]) * 100 }, href: "/dashboards" });
  }
  if (col.truy_van) {
    const w28 = windowEnding(dataMax, 28);
    const q = new Map<string, { clicks: number; imp: number; posW: number; posImp: number }>();
    for (const r of rows) {
      const d = dayOf(r[date]);
      if (!d || d < w28.from || d > w28.to) continue;
      const k = str(r[col.truy_van]);
      const imp = num(r[col.hien_thi!]);
      if (!k || imp === null) continue;
      const a = q.get(k) ?? { clicks: 0, imp: 0, posW: 0, posImp: 0 };
      a.imp += imp;
      a.clicks += num(r[col.nhap_chuot!]) ?? 0;
      const pos = col.vi_tri ? num(r[col.vi_tri]) : null;
      if (pos !== null) {
        a.posW += pos * imp;
        a.posImp += imp;
      }
      q.set(k, a);
    }
    const list = [...q.entries()].map(([k, a]) => ({ k, ...a, pos: a.posImp > 0 ? a.posW / a.posImp : null, ctr: a.imp > 0 ? a.clicks / a.imp : 0 }));
    if (col.vi_tri) {
      for (const x of list.filter((x) => x.pos !== null && x.pos >= NEAR_PAGE1_MIN && x.pos <= NEAR_PAGE1_MAX && x.imp >= MIN_QUERY_IMPRESSIONS).sort((a, b) => b.imp - a.imp)) {
        out.push({ id: id("seo_near_page1", x.k), vertical: "digital", kind: "seo_near_page1", priority: "medium", subject: x.k, params: { position: x.pos!, impressions: x.imp }, href: "/dashboards" });
      }
    }
    for (const x of list.filter((x) => x.imp >= LOW_CTR_IMPRESSIONS && x.ctr < SEO_LOW_CTR && (x.pos === null || x.pos <= 10)).sort((a, b) => b.imp - a.imp)) {
      out.push({ id: id("seo_low_ctr", x.k), vertical: "digital", kind: "seo_low_ctr", priority: "medium", subject: x.k, params: { ctr: x.ctr, impressions: x.imp, position: x.pos ?? 0 }, href: "/dashboards" });
    }
  }
  return capPerKind(out.sort((a, b) => rank[a.priority] - rank[b.priority]));
}
