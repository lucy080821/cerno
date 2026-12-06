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

export type ProfitGrain = "day" | "week" | "month" | "quarter";

export interface PeriodProfit {
  /** Khoá sắp xếp: ngày đầu của kỳ (yyyy-mm-dd). */
  key: string;
  /** Nhãn ngắn trên trục: 05/03 (ngày, tuần), T3/26 (tháng), Q1/26 (quý). */
  label: string;
  profit: number;
  orders: number;
}

const DAY_MS = 86_400_000;
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Gộp lãi theo ngày thành kỳ dài hơn để biểu đồ không dày đặc: tối đa ~14 ngày thì theo ngày, tối đa ~16 tuần thì theo tuần
 * (bắt đầu thứ Hai), tối đa ~3 năm thì theo tháng, dài hơn thì theo quý. Kỳ không có đơn nào vẫn hiện với lãi 0.
 */
export function profitByPeriod(daily: { date: string; profit: number; orders?: number }[]): { grain: ProfitGrain; rows: PeriodProfit[] } {
  const days = daily.filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d.date));
  if (days.length === 0) return { grain: "day", rows: [] };
  const sorted = [...days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const first = utc(sorted[0].date), last = utc(sorted[sorted.length - 1].date);
  const span = Math.round((last - first) / DAY_MS) + 1;
  const grain: ProfitGrain = span <= 14 ? "day" : span <= 112 ? "week" : span <= 1096 ? "month" : "quarter";

  const startOf = (ms: number): number => {
    const d = new Date(ms);
    if (grain === "day") return ms;
    if (grain === "week") return ms - ((d.getUTCDay() + 6) % 7) * DAY_MS;
    const m = grain === "month" ? d.getUTCMonth() : Math.floor(d.getUTCMonth() / 3) * 3;
    return Date.UTC(d.getUTCFullYear(), m, 1);
  };
  const next = (ms: number): number => {
    const d = new Date(ms);
    if (grain === "day") return ms + DAY_MS;
    if (grain === "week") return ms + 7 * DAY_MS;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (grain === "month" ? 1 : 3), 1);
  };
  const labelOf = (ms: number): string => {
    const k = iso(ms);
    const yy = k.slice(2, 4);
    if (grain === "month") return `T${+k.slice(5, 7)}/${yy}`;
    if (grain === "quarter") return `Q${Math.floor((+k.slice(5, 7) - 1) / 3) + 1}/${yy}`;
    return `${k.slice(8, 10)}/${k.slice(5, 7)}`;
  };

  const map = new Map<string, PeriodProfit>();
  for (let ms = startOf(first); ms <= last; ms = next(ms)) {
    const key = iso(ms);
    map.set(key, { key, label: labelOf(ms), profit: 0, orders: 0 });
  }
  for (const d of sorted) {
    const row = map.get(iso(startOf(utc(d.date))));
    if (!row) continue;
    row.profit += d.profit;
    row.orders += d.orders ?? 0;
  }
  return { grain, rows: [...map.values()] };
}
