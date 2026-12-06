import type { ProductProfit } from "./order-profit";

/**
 * So sánh lãi từng sản phẩm giữa hai khoảng cùng độ dài (hàm thuần).
 * Chỉ coi là "thay đổi" khi chênh lệch đủ lớn: ít nhất `MIN_CHANGE` đồng và `MIN_CHANGE_PCT` so với mức kỳ trước,
 * để nhiễu vài đơn không thành cảnh báo.
 */

export const MIN_CHANGE = 500;
export const MIN_CHANGE_PCT = 0.1;

export type SkuTrend = "better" | "worse" | "same" | "new" | "gone" | "unknown";

export interface SkuCompareRow {
  key: string;
  name: string;
  channels: string[];
  prevProfit: number | null;
  curProfit: number | null;
  /** curProfit − prevProfit khi cả hai có số. */
  delta: number | null;
  prevPerOrder: number | null;
  curPerOrder: number | null;
  prevOrders: number;
  curOrders: number;
  trend: SkuTrend;
}

const isNum = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

export function compareProducts(cur: ProductProfit[], prev: ProductProfit[]): SkuCompareRow[] {
  const prevBy = new Map(prev.map((p) => [p.key, p]));
  const curBy = new Map(cur.map((p) => [p.key, p]));
  const keys = new Set([...curBy.keys(), ...prevBy.keys()]);
  const rows: SkuCompareRow[] = [];
  for (const key of keys) {
    const c = curBy.get(key);
    const p = prevBy.get(key);
    const base = c ?? p!;
    const curProfit = c?.profit ?? null;
    const prevProfit = p?.profit ?? null;
    const delta = isNum(curProfit) && isNum(prevProfit) ? curProfit - prevProfit : null;
    rows.push({
      key,
      name: base.name,
      channels: base.channels,
      prevProfit,
      curProfit,
      delta,
      prevPerOrder: p?.profitPerOrder ?? null,
      curPerOrder: c?.profitPerOrder ?? null,
      prevOrders: p?.orders ?? 0,
      curOrders: c?.orders ?? 0,
      trend: trendOf(c, p, delta, prevProfit),
    });
  }
  // Xấu nhất trước (chênh lệch âm lớn nhất), rồi các dòng không so được.
  return rows.sort((a, b) => {
    const ad = a.delta ?? Number.POSITIVE_INFINITY;
    const bd = b.delta ?? Number.POSITIVE_INFINITY;
    return ad - bd || a.name.localeCompare(b.name, "vi");
  });
}

function trendOf(c: ProductProfit | undefined, p: ProductProfit | undefined, delta: number | null, prevProfit: number | null): SkuTrend {
  if (c && !p) return "new";
  if (p && !c) return "gone";
  if (delta === null || !isNum(prevProfit)) return "unknown";
  const limit = Math.max(MIN_CHANGE, Math.abs(prevProfit) * MIN_CHANGE_PCT);
  if (Math.abs(delta) < limit) return "same";
  return delta > 0 ? "better" : "worse";
}

/** Khoảng liền trước, cùng số ngày: từ..đến đều là yyyy-mm-dd (gồm cả hai đầu). */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const days = Math.round((ms(to) - ms(from)) / 86_400_000) + 1;
  return { from: iso(ms(from) - days * 86_400_000), to: iso(ms(from) - 86_400_000) };
}
