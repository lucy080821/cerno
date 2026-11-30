import type { Row } from "@dashboard/chart-engine";
import { capPerKind, ctxMissing, slug, str, sumBy, weeks, windowEnding } from "./helpers";
import type { Ctx, VTodo } from "./types";

/** Quảng cáo đa nền tảng: chiến dịch tốn tiền mà không ra kết quả, lỗ (ROAS < 1), CPA tăng, CTR thấp. */
export const MIN_SPEND = 100_000;
/** Chiến dịch chỉ đáng nhắc khi chiếm ít nhất ngần này tổng chi phí (tránh nhắc chiến dịch vài chục nghìn). */
export const MIN_SPEND_SHARE = 0.05;
export const CPA_UP_RATIO = 1.3;
export const MIN_CONVERSIONS = 3;
export const MIN_IMPRESSIONS = 10_000;
export const LOW_CTR = 0.005;

export function detectAd(ctx: Ctx): VTodo[] {
  const { col, rows, dataMax } = ctx;
  const date = col.ngay!;
  const campCol = col.chien_dich!;
  const platCol = col.nen_tang;
  const keyOf = (r: Row) => {
    const c = str(r[campCol]);
    if (!c) return null;
    const p = platCol ? str(r[platCol]) : null;
    return p ? `${p}\u0000${c}` : `\u0000${c}`;
  };
  const roles = [col.chi_phi, col.chuyen_doi, col.doanh_thu_qc, col.hien_thi, col.nhap_chuot];
  // Chỉ số: 0 chi phí, 1 chuyển đổi, 2 doanh thu, 3 hiển thị, 4 nhấp.
  const w14 = windowEnding(dataMax, 14);
  const { cur, prev } = weeks(dataMax);
  const d14 = sumBy(rows, date, w14, keyOf, roles);
  const d7 = sumBy(rows, date, cur, keyOf, roles);
  const dPrev = sumBy(rows, date, prev, keyOf, roles);
  const totalSpend = [...d14.values()].reduce((s, v) => s + v[0], 0);
  const significant = (spend: number) => spend >= Math.max(MIN_SPEND, totalSpend * MIN_SPEND_SHARE);
  const name = (key: string) => {
    const [p, c] = key.split("\u0000");
    return { subject: p ? `${c} (${p})` : c!, platform: p || "" };
  };
  const out: VTodo[] = [];
  const flagged = new Set<string>();

  const byDesc = [...d14.entries()].sort((a, b) => b[1][0] - a[1][0]);
  for (const [key, v] of byDesc) {
    if (!significant(v[0])) continue;
    const { subject, platform } = name(key);
    const id = (k: string) => `${ctx.vertical}:${k}:${slug(key)}`;
    if (col.chuyen_doi && v[1] === 0) {
      flagged.add(key);
      out.push({ id: id("ad_no_result"), vertical: "ad", kind: "ad_no_result", priority: "high", subject, params: { spend: v[0], platform }, href: "/dashboards" });
      continue;
    }
    if (col.doanh_thu_qc && v[2] < v[0]) {
      flagged.add(key);
      out.push({ id: id("ad_roas_low"), vertical: "ad", kind: "ad_roas_low", priority: "high", subject, params: { spend: v[0], revenue: v[2], roas: v[0] > 0 ? v[2] / v[0] : 0, platform }, href: "/dashboards" });
    }
  }
  for (const [key, v] of byDesc) {
    if (flagged.has(key) || !significant(v[0])) continue;
    const { subject, platform } = name(key);
    const c7 = d7.get(key);
    const cp = dPrev.get(key);
    if (col.chuyen_doi && c7 && cp && c7[1] >= MIN_CONVERSIONS && cp[1] >= MIN_CONVERSIONS && cp[0] > 0) {
      const cpa = c7[0] / c7[1];
      const prevCpa = cp[0] / cp[1];
      if (prevCpa > 0 && cpa / prevCpa >= CPA_UP_RATIO) {
        out.push({ id: `${ctx.vertical}:ad_cpa_up:${slug(key)}`, vertical: "ad", kind: "ad_cpa_up", priority: "medium", subject, params: { cpa, prevCpa, pct: (cpa / prevCpa - 1) * 100, platform }, href: "/dashboards" });
        continue;
      }
    }
    if (col.hien_thi && col.nhap_chuot && v[3] >= MIN_IMPRESSIONS && v[4] / v[3] < LOW_CTR) {
      out.push({ id: `${ctx.vertical}:ad_ctr_low:${slug(key)}`, vertical: "ad", kind: "ad_ctr_low", priority: "medium", subject, params: { ctr: v[4] / v[3], impressions: v[3], platform }, href: "/dashboards" });
    }
  }

  const missing = ctxMissing(ctx, ["chuyen_doi", "doanh_thu_qc"]);
  if (missing.length) {
    out.push({ id: `${ctx.vertical}:missing_columns:ad`, vertical: "ad", kind: "missing_columns", priority: "data", params: { columns: missing.join(", "), metric: col.doanh_thu_qc ? "CPA" : "ROAS" }, href: "/sources" });
  }
  const rank = { data: 0, high: 1, medium: 2, low: 3 } as const;
  return capPerKind(out.sort((a, b) => rank[a.priority] - rank[b.priority]));
}
