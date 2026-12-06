import { THIN_MARGIN, type ProductProfit, type ProfitSummary } from "./order-profit";

/**
 * Hàm thuần cho trang Tổng quan: kết luận nhanh về tình hình kinh doanh và phân tích "cứ 100đ doanh thu thì đi đâu".
 * Tách khỏi giao diện để kiểm thử được; mọi con số lấy từ `ProfitSummary` đã tính sẵn, không tính lại.
 */

export type Verdict = "loss" | "thin" | "ok";

/** Tình hình chung của kỳ: đang lỗ, lãi mỏng (biên dưới ngưỡng) hay đang lãi. */
export function verdictOf(s: ProfitSummary): Verdict {
  if (s.profit < 0) return "loss";
  if (s.margin !== null && s.margin < THIN_MARGIN) return "thin";
  return "ok";
}

/** Cứ 1 đồng doanh thu: bao nhiêu vào giá vốn, phí sàn, quảng cáo và bao nhiêu còn lại là lãi. Null nếu không có doanh thu. */
export interface MoneyShares {
  cost: number;
  fee: number;
  ads: number;
  profit: number;
  /** Phần còn lại không nằm trong 4 mục trên (ship, hoàn/hủy, ...). Âm nghĩa là khoản thu thêm lớn hơn chi phí; giao diện coi như 0. */
  other: number;
}

export function moneyShares(s: ProfitSummary): MoneyShares | null {
  if (!s.revenue || s.revenue <= 0) return null;
  const cost = s.cost / s.revenue;
  const fee = s.fee / s.revenue;
  const ads = s.adCost / s.revenue;
  const profit = s.profit / s.revenue;
  return { cost, fee, ads, profit, other: 1 - cost - fee - ads - profit };
}

/** Sản phẩm kéo lãi (lãi dương cao nhất) và kéo lỗ (lãi âm thấp nhất), chỉ tính sản phẩm đã đủ giá vốn để có lãi. */
export function topProducts(products: ProductProfit[], n: number): { up: ProductProfit[]; down: ProductProfit[] } {
  const rated = products.filter((p) => p.profit !== null && p.orders > 0);
  return {
    up: rated.filter((p) => (p.profit ?? 0) > 0).sort((a, b) => (b.profit ?? 0) - (a.profit ?? 0)).slice(0, n),
    down: rated.filter((p) => (p.profit ?? 0) < 0).sort((a, b) => (a.profit ?? 0) - (b.profit ?? 0)).slice(0, n),
  };
}

/** Lãi cộng dồn theo ngày (sắp theo ngày tăng dần): điểm cuối là lãi cả kỳ. */
export function cumulativeProfit(daily: { date: string; profit: number }[]): { date: string; value: number }[] {
  let running = 0;
  return [...daily]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((d) => {
      running += d.profit;
      return { date: d.date, value: running };
    });
}
