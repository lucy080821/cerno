import type { ProductProfit } from "./order-profit";
import { parseNumber } from "@/lib/google/parse-number";

/** Dòng của bảng Sản phẩm: sản phẩm có trong đơn hàng và/hoặc chỉ có trong bảng giá vốn. */
export interface ProductRowLike {
  name: string;
  sku: string | null;
  product: ProductProfit | null;
  catalogCost: number | null;
}

/** Tình trạng của một sản phẩm (cùng thứ tự ưu tiên với huy hiệu ở cột Tình trạng). */
export type ProductStatus = "missing" | "loss" | "profit" | "onlybad" | "waiting" | "unsold";

export const STATUS_ORDER: ProductStatus[] = ["profit", "loss", "missing", "onlybad", "waiting", "unsold"];

export function statusOf(r: ProductRowLike): ProductStatus {
  const p = r.product;
  if (p && p.costMissing && r.catalogCost === null) return "missing";
  if (p?.profit !== null && p?.profit !== undefined) return p.profit < 0 ? "loss" : "profit";
  if (p && p.orders === 0) return "onlybad";
  if (p && p.missingCostOrders > 0) return "waiting";
  return "unsold";
}

/** Bỏ dấu tiếng Việt, chữ thường, gộp khoảng trắng: để gõ "kem chong nang" vẫn ra "Kem chống nắng". */
export const fold = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();

export interface ProductFilter {
  /** Tìm nhanh theo tên hoặc mã SKU. */
  q: string;
  /** "all" hoặc tên kênh (Shopee, TikTok Shop...). */
  channel: string;
  status: "all" | ProductStatus;
  /** Lãi mỗi đơn (đồng), chuỗi người dùng gõ; trống = không giới hạn. */
  profitMin: string;
  profitMax: string;
  /** Giá bán trung bình (đồng). */
  priceMin: string;
  priceMax: string;
}

export const EMPTY_FILTER: ProductFilter = { q: "", channel: "all", status: "all", profitMin: "", profitMax: "", priceMin: "", priceMax: "" };

/** Ô khoảng số: trống = không giới hạn; có chữ nhưng không đọc được = bỏ qua (UI báo ô sai). */
export function boundOf(text: string): number | null {
  const t = text.trim();
  return t ? parseNumber(t) : null;
}

export function isFiltering(f: ProductFilter, defaultStatus: ProductFilter["status"] = "all"): boolean {
  return !!f.q.trim() || f.channel !== "all" || f.status !== defaultStatus || !!f.profitMin.trim() || !!f.profitMax.trim() || !!f.priceMin.trim() || !!f.priceMax.trim();
}

const within = (v: number | null | undefined, lo: number | null, hi: number | null): boolean => {
  if (lo === null && hi === null) return true;
  // Sản phẩm chưa có số (chưa đủ giá vốn, chưa bán) không nằm trong bất kỳ khoảng nào.
  if (v === null || v === undefined) return false;
  return (lo === null || v >= lo) && (hi === null || v <= hi);
};

export function filterProducts<T extends ProductRowLike>(rows: T[], f: ProductFilter): T[] {
  const q = fold(f.q);
  const pLo = boundOf(f.profitMin), pHi = boundOf(f.profitMax), gLo = boundOf(f.priceMin), gHi = boundOf(f.priceMax);
  return rows.filter((r) => {
    if (q && !fold(r.name).includes(q) && !fold(r.sku ?? "").includes(q)) return false;
    if (f.channel !== "all" && !r.product?.channels.includes(f.channel)) return false;
    if (f.status !== "all" && statusOf(r) !== f.status) return false;
    if (!within(r.product?.profitPerOrder, pLo, pHi)) return false;
    if (!within(r.product?.avgPrice, gLo, gHi)) return false;
    return true;
  });
}
