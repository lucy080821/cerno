import { productKey, settle, summarize, type FeeEstimator, type OrderProfit, type ProductProfit, type ProfitSummary } from "./order-profit";

/**
 * Mô phỏng "nếu… thì…" trên các đơn đã tính lãi. Hàm thuần, không đụng dữ liệu thật.
 *
 * Giả định (giao diện phải nói rõ): SỐ ĐƠN KHÔNG ĐỔI khi đổi giá (thực tế tăng giá thường làm đơn giảm); chỉ các đơn hợp lệ
 * đổi giá/giá vốn; quảng cáo đổi theo % cho mọi đơn của kênh. Phí sàn tính lại theo cùng biểu phí khi phí đó là số ước tính;
 * phí ghi sẵn trong file thì co giãn theo doanh thu (xấp xỉ: phần cố định mỗi đơn như Phí Hạ Tầng bị co giãn theo).
 */

export interface Scenario {
  /** Đổi giá bán theo % cho sản phẩm (khoá = SKU hoặc tên, như `productKey`). */
  prices?: { key: string; deltaPct: number }[];
  /** Đặt giá vốn mỗi cái (đồng) cho sản phẩm. */
  unitCosts?: { key: string; unitCost: number }[];
  /** Đổi chi phí quảng cáo theo % cho kênh ("*" = mọi kênh). */
  ads?: { channel: string; deltaPct: number }[];
}

export const MIN_PRICE_DELTA_PCT = -90;
export const MAX_PRICE_DELTA_PCT = 1000;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Trả về bản đơn sau khi áp kịch bản; đơn không bị ảnh hưởng được dùng lại nguyên (không sao chép). */
export function applyScenario(orders: OrderProfit[], sc: Scenario, estimateFee?: FeeEstimator): OrderProfit[] {
  const price = new Map((sc.prices ?? []).map((p) => [p.key, 1 + clamp(p.deltaPct, MIN_PRICE_DELTA_PCT, MAX_PRICE_DELTA_PCT) / 100]));
  const cost = new Map((sc.unitCosts ?? []).filter((c) => Number.isFinite(c.unitCost) && c.unitCost >= 0).map((c) => [c.key, c.unitCost]));
  const ads = new Map((sc.ads ?? []).map((a) => [a.channel, 1 + Math.max(-100, a.deltaPct) / 100]));
  const adK = (channel: string) => ads.get(channel) ?? ads.get("*") ?? 1;
  if (!price.size && !cost.size && !ads.size) return orders;

  return orders.map((o) => {
    const k = adK(o.channel);
    const touchesLine = o.valid && o.lines.some((l) => {
      const key = productKey(l.sku, l.product);
      return key !== null && (price.has(key) || cost.has(key));
    });
    if (!touchesLine && k === 1) return o;
    const n: OrderProfit = { ...o, lines: o.lines.map((l) => ({ ...l })) };
    n.adCost = o.adCost * k;
    if (touchesLine) {
      const oldRevenue = o.revenue;
      for (const l of n.lines) {
        const key = productKey(l.sku, l.product);
        if (key === null) continue;
        const f = price.get(key);
        if (f !== undefined) {
          l.revenue *= f;
          l.gross *= f;
          l.discount *= f;
        }
        const c = cost.get(key);
        if (c !== undefined && l.quantity > 0) l.cost = c * l.quantity;
      }
      n.revenue = n.lines.reduce((s, l) => s + l.revenue, 0);
      n.discount = n.lines.reduce((s, l) => s + l.discount, 0);
      n.costKnown = n.lines.every((l) => l.cost !== null);
      n.cost = n.lines.reduce((s, l) => s + (l.cost ?? 0), 0);
      if (n.revenue !== oldRevenue) {
        const est = n.feeEstimated && estimateFee ? estimateFee(n) : null;
        n.fee = est !== null ? est : oldRevenue > 0 ? (o.fee * n.revenue) / oldRevenue : o.fee;
      }
    }
    settle(n);
    return n;
  });
}

/** Các số chính để so sánh trước/sau. */
export interface Metrics {
  profit: number;
  revenue: number;
  margin: number | null;
  avgProfit: number | null;
  /** Số đơn đã tính được lãi. */
  computable: number;
  lossOrders: number;
  missingCost: number;
}

export const metricsOf = (s: ProfitSummary): Metrics => ({
  profit: s.profit, revenue: s.revenue, margin: s.margin, avgProfit: s.avgProfit, computable: s.computable, lossOrders: s.loss, missingCost: s.missingCost,
});

export interface ScenarioProduct {
  key: string;
  name: string;
  before: { profit: number | null; profitPerOrder: number | null; avgPrice: number | null; unitCost: number | null };
  after: { profit: number | null; profitPerOrder: number | null; avgPrice: number | null; unitCost: number | null };
}

export interface ScenarioResult {
  before: Metrics;
  after: Metrics;
  products: ScenarioProduct[];
}

const productView = (p: ProductProfit | undefined) => ({ profit: p?.profit ?? null, profitPerOrder: p?.profitPerOrder ?? null, avgPrice: p?.avgPrice ?? null, unitCost: p?.unitCost ?? null });

/** So sánh tổng thể và từng sản phẩm bị đụng tới. `base` = tổng hợp hiện tại của `orders` (truyền vào để khỏi tính lại). */
export function runScenario(orders: OrderProfit[], sc: Scenario, estimateFee?: FeeEstimator, base: ProfitSummary = summarize(orders)): ScenarioResult {
  const after = summarize(applyScenario(orders, sc, estimateFee));
  const keys = [...new Set([...(sc.prices ?? []).map((p) => p.key), ...(sc.unitCosts ?? []).map((c) => c.key)])];
  const find = (s: ProfitSummary, key: string) => s.products.find((p) => p.key === key);
  return {
    before: metricsOf(base),
    after: metricsOf(after),
    products: keys.flatMap((key) => {
      const b = find(base, key);
      const a = find(after, key);
      return b || a ? [{ key, name: (b ?? a)!.name, before: productView(b), after: productView(a) }] : [];
    }),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Giá bán để đạt biên lãi mục tiêu

export type TargetPriceResult =
  | { ok: true; deltaPct: number; price: number; avgPrice: number; margin: number }
  | { ok: false; reason: "no_data" | "unknown_cost" | "unreachable" };

/** Biên lãi mục tiêu cho phép: 1%..90%. */
export const MIN_TARGET_MARGIN = 0.01;
export const MAX_TARGET_MARGIN = 0.9;

/** Biên lãi của MỘT sản phẩm (lãi / doanh thu của sản phẩm) sau khi đổi giá `deltaPct`, chỉ tính trên các đơn có sản phẩm đó. */
function marginAt(subset: OrderProfit[], key: string, deltaPct: number, estimateFee?: FeeEstimator): { margin: number; avgPrice: number } | null {
  const p = summarize(applyScenario(subset, { prices: [{ key, deltaPct }] }, estimateFee)).products.find((x) => x.key === key);
  if (!p || p.profit === null || p.revenue <= 0) return null;
  return { margin: p.profit / p.revenue, avgPrice: p.avgPrice ?? 0 };
}

/**
 * Tìm mức đổi giá nhỏ nhất để biên lãi của sản phẩm đạt `target` (0,01–0,9), bằng tìm nhị phân (biên lãi tăng theo giá).
 * Chỉ chạy được khi sản phẩm đã biết giá vốn ở mọi đơn. Giá bán trả về là giá trung bình mỗi cái sau khi đổi.
 * `orders` nên là các đơn đã có sản phẩm (truyền cả tập cũng được).
 */
export function priceForMargin(orders: OrderProfit[], key: string, target: number, estimateFee?: FeeEstimator): TargetPriceResult {
  const t = clamp(target, MIN_TARGET_MARGIN, MAX_TARGET_MARGIN);
  const subset = orders.filter((o) => o.lines.some((l) => productKey(l.sku, l.product) === key));
  const s0 = summarize(subset).products.find((p) => p.key === key);
  if (!s0 || s0.orders === 0) return { ok: false, reason: "no_data" };
  if (s0.profit === null) return { ok: false, reason: "unknown_cost" };
  const at = (d: number) => marginAt(subset, key, d, estimateFee);
  let lo = MIN_PRICE_DELTA_PCT;
  let hi = MAX_PRICE_DELTA_PCT;
  const top = at(hi);
  const bottom = at(lo);
  if (!top || !bottom || top.margin < t) return { ok: false, reason: "unreachable" };
  if (bottom.margin >= t) hi = lo; // giảm giá tối đa vẫn đạt: trả mức thấp nhất
  else {
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      const m = at(mid);
      if (m && m.margin >= t) hi = mid;
      else lo = mid;
    }
  }
  const r = at(hi);
  if (!r) return { ok: false, reason: "unreachable" };
  return { ok: true, deltaPct: hi, price: r.avgPrice, avgPrice: s0.avgPrice ?? 0, margin: r.margin };
}
