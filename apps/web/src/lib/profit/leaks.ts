import type { LossReason, ProductProfit, ProfitSummary } from "./order-profit";
import { MIN_ORDERS_FOR_TREND } from "./todos";

/**
 * "Tiền đang rò rỉ": tổng hợp MỘT màn cho người bán biết tiền mất ở đâu (hàm thuần, không dùng AI).
 *
 * Quy tắc tránh cộng trùng: `reasons` chia mỗi đơn lỗ vào ĐÚNG MỘT nguyên nhân nên tổng các nguyên nhân = tổng tiền mất ở đơn lỗ.
 * Phần theo sản phẩm (`products`, `adHeavy`) là cách nhìn khác của CÙNG khoản tiền đó, nên giao diện không được cộng chúng lại.
 */

export interface LeakReason {
  reason: LossReason;
  orders: number;
  /** Số tiền mất (dương). */
  amount: number;
}

export interface LeakProduct {
  key: string;
  name: string;
  sku: string | null;
  channels: string[];
  orders: number;
  /** Lãi của sản phẩm (âm). Đã trừ phần mất ở đơn hoàn/hủy. */
  profit: number;
  profitPerOrder: number | null;
}

export interface LeakAdHeavy {
  key: string;
  name: string;
  orders: number;
  /** Chi phí quảng cáo mỗi đơn và doanh thu gộp (đã trừ phí/giá vốn/ship) mỗi đơn, để so sánh. */
  adPerOrder: number;
  grossPerOrder: number;
}

export interface LeakOverview {
  /** Tổng tiền mất ở các đơn lỗ (dương). Bằng tổng `reasons`. */
  lossTotal: number;
  lossOrders: number;
  reasons: LeakReason[];
  /** Sản phẩm đang lỗ, xếp mất nhiều nhất trước (tối đa `TOP`). */
  products: LeakProduct[];
  /** Sản phẩm mà quảng cáo ăn hết ≥ 60% phần còn lại (tối đa `TOP`). */
  adHeavy: LeakAdHeavy[];
  /** Đơn lãi dưới ngưỡng mỏng (gần như không có lãi). */
  thinOrders: number;
  /** Đơn chưa tính được lãi vì thiếu giá vốn: con số tiền chưa biết, nên không cộng vào tổng. */
  unknownOrders: number;
  feeEstimated: number;
  shipEstimated: number;
}

export const LEAK_TOP = 5;
/** Ngưỡng quảng cáo ăn lãi, trùng với việc "ads_product" ở todos.ts. */
export const ADS_HEAVY_SHARE = 0.6;

export function buildLeaks(s: ProfitSummary): LeakOverview {
  const reasons: LeakReason[] = s.reasons
    .filter((r) => r.amount < 0)
    .map((r) => ({ reason: r.reason, orders: r.orders, amount: -r.amount }))
    .sort((a, b) => b.amount - a.amount);
  const lossTotal = reasons.reduce((n, r) => n + r.amount, 0);

  const losing = s.products
    .filter((p) => p.profit !== null && p.profit < 0 && p.orders >= MIN_ORDERS_FOR_TREND)
    .sort((a, b) => (a.profit ?? 0) - (b.profit ?? 0))
    .slice(0, LEAK_TOP)
    .map((p) => toLeakProduct(p));

  const adHeavy: LeakAdHeavy[] = s.products
    .filter((p) => p.profit !== null && p.orders >= MIN_ORDERS_FOR_TREND && p.adCost > 0)
    .map((p) => ({ p, gross: p.revenue + p.shippingIn - p.fee - p.cost - p.shipCost }))
    .filter(({ p, gross }) => gross > 0 && p.adCost / gross >= ADS_HEAVY_SHARE)
    .sort((a, b) => b.p.adCost - a.p.adCost)
    .slice(0, LEAK_TOP)
    .map(({ p, gross }) => ({ key: p.key, name: p.name, orders: p.orders, adPerOrder: p.adCost / p.orders, grossPerOrder: gross / p.orders }));

  return {
    lossTotal,
    lossOrders: reasons.reduce((n, r) => n + r.orders, 0),
    reasons,
    products: losing,
    adHeavy,
    thinOrders: s.thin,
    unknownOrders: s.missingCost,
    feeEstimated: s.feeEstimated,
    shipEstimated: s.shipEstimated,
  };
}

function toLeakProduct(p: ProductProfit): LeakProduct {
  return { key: p.key, name: p.name, sku: p.sku, channels: p.channels, orders: p.orders, profit: p.profit ?? 0, profitPerOrder: p.profitPerOrder };
}
