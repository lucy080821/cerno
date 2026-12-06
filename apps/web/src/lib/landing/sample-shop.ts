import type { Row } from "@dashboard/chart-engine";
import { COL } from "@/lib/orders/canonical";
import { buildOrders, summarize, type FeeEstimator, type OrderProfit, type ProductProfit } from "@/lib/profit/order-profit";
import { applyScenario, type Scenario } from "@/lib/profit/simulate";

/**
 * Shop MẪU cho công cụ "Thử thay đổi" trên trang giới thiệu (khách chưa đăng nhập nên không có đơn thật).
 * Số liệu BỊA nhưng tất định (cùng hạt giống ra cùng đơn), dựng theo đúng cột chuẩn của nguồn "Đơn hàng đa kênh" rồi
 * tính bằng ĐÚNG `buildOrders` / `applyScenario` / `summarize` của các trang lãi, nên trang giới thiệu tính lãi y như app.
 * Phí sàn là số ước tính: hoa hồng theo sản phẩm + 6% phí giao dịch + 3.000đ mỗi đơn (gần với biểu phí Shopee/TikTok Shop).
 */

export interface SampleProduct {
  sku: string;
  name: string;
  price: number;
  unitCost: number;
  /** Hoa hồng theo ngành (0,155 = 15,5%). */
  commission: number;
  /** Quảng cáo trung bình mỗi đơn (đồng). */
  adPerOrder: number;
  /** Số đơn trong 30 ngày. */
  orders: number;
  /** Tỷ lệ đơn hoàn trả và đơn hủy. */
  returnRate: number;
  cancelRate: number;
}

export const SAMPLE_PRODUCTS: SampleProduct[] = [
  { sku: "KCN-50", name: "Kem chống nắng SPF50 50g", price: 229_000, unitCost: 118_000, commission: 0.155, adPerOrder: 16_000, orders: 120, returnRate: 0.03, cancelRate: 0.04 },
  { sku: "AT-BASIC", name: "Áo thun cotton basic", price: 159_000, unitCost: 72_000, commission: 0.17, adPerOrder: 31_000, orders: 95, returnRate: 0.09, cancelRate: 0.05 },
  { sku: "TN-TWS", name: "Tai nghe bluetooth TWS", price: 289_000, unitCost: 205_000, commission: 0.11, adPerOrder: 42_000, orders: 70, returnRate: 0.1, cancelRate: 0.06 },
  { sku: "BGN-500", name: "Bình giữ nhiệt 500ml", price: 189_000, unitCost: 88_000, commission: 0.135, adPerOrder: 14_000, orders: 60, returnRate: 0.02, cancelRate: 0.03 },
  { sku: "SON-LI", name: "Son kem lì", price: 119_000, unitCost: 46_000, commission: 0.155, adPerOrder: 22_000, orders: 85, returnRate: 0.04, cancelRate: 0.05 },
  { sku: "OP-IP15", name: "Ốp lưng iPhone 15", price: 59_000, unitCost: 22_000, commission: 0.17, adPerOrder: 14_000, orders: 75, returnRate: 0.06, cancelRate: 0.07 },
];

export const TRANSACTION_RATE = 0.06;
export const FIXED_FEE = 3_000;
/** Ngày cuối của dữ liệu mẫu; 30 ngày tính lùi từ đây. */
const LAST_DAY = Date.UTC(2026, 10, 30);
const CHANNELS = ["Shopee", "TikTok Shop"];

/** Bộ sinh số ngẫu nhiên tất định (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const day = (offset: number) => new Date(LAST_DAY - offset * 86_400_000).toISOString().slice(0, 10);
const round = (n: number) => Math.round(n / 100) * 100;

/** Các dòng đơn hàng (cột chuẩn) của shop mẫu. Mỗi đơn một cái, để "giá bán mỗi đơn" và "giá bán mỗi cái" là một số. */
export function sampleRows(seed = 7): Row[] {
  const r = rng(seed);
  const rows: Row[] = [];
  let n = 0;
  for (const p of SAMPLE_PRODUCTS) {
    for (let i = 0; i < p.orders; i++) {
      n++;
      const qty = 1;
      // Giá bán dao động nhẹ quanh giá niêm yết (voucher của shop, giá theo phân loại).
      const gross = round(p.price * qty * (0.94 + r() * 0.08));
      const x = r();
      const status = x < p.cancelRate ? "Đã hủy" : x < p.cancelRate + p.returnRate ? "Hoàn trả" : "Hoàn thành";
      const valid = status === "Hoàn thành";
      const ad = round(p.adPerOrder * (0.55 + r() * 0.9));
      rows.push({
        [COL.channel]: CHANNELS[r() < 0.62 ? 0 : 1],
        [COL.orderId]: `MAU${String(n).padStart(4, "0")}`,
        [COL.date]: day(Math.floor(r() * 30)),
        [COL.status]: status,
        [COL.sku]: p.sku,
        [COL.product]: p.name,
        [COL.quantity]: qty,
        [COL.revenue]: gross,
        [COL.netRevenue]: valid ? gross : 0,
        [COL.orders]: 1,
        [COL.cancelledOrders]: status === "Đã hủy" ? 1 : 0,
        [COL.cost]: valid ? p.unitCost * qty : 0,
        [COL.adCost]: ad,
      });
    }
  }
  return rows;
}

const commissionOf = new Map(SAMPLE_PRODUCTS.map((p) => [p.sku, p.commission]));

/** Phí sàn ước tính của shop mẫu; đơn hoàn tính trên giá trị gốc (sàn vẫn thu phí khi hoàn tiền ngay). */
export const sampleFee: FeeEstimator = (o) => {
  let fee = FIXED_FEE;
  for (const l of o.lines) {
    const base = o.status === "Hoàn trả" ? l.gross : l.revenue;
    fee += base * ((commissionOf.get(l.sku ?? "") ?? 0.15) + TRANSACTION_RATE);
  }
  return Math.round(fee);
};

export function sampleOrders(): OrderProfit[] {
  return buildOrders(sampleRows(), sampleFee);
}

// ---------------------------------------------------------------------------------------------------------------------
// "Số của bạn": một sản phẩm do khách nhập

export interface CustomInput {
  price: number;
  unitCost: number;
  /** Tổng phí sàn theo % giá bán (0,2 = 20%). */
  feeRate: number;
  adPerOrder: number;
}

export const CUSTOM_KEY = "SP-CUA-BAN";
export const CUSTOM_ORDERS = 100;

/** 100 đơn giống nhau của sản phẩm khách nhập, để dùng chung bộ máy tính lãi. */
export function customOrders(c: CustomInput): { orders: OrderProfit[]; fee: FeeEstimator } {
  const rows: Row[] = Array.from({ length: CUSTOM_ORDERS }, (_, i) => ({
    [COL.channel]: "Shopee",
    [COL.orderId]: `C${i + 1}`,
    [COL.date]: day(i % 30),
    [COL.status]: "Hoàn thành",
    [COL.sku]: CUSTOM_KEY,
    [COL.product]: "Sản phẩm của tôi",
    [COL.quantity]: 1,
    [COL.revenue]: c.price,
    [COL.netRevenue]: c.price,
    [COL.cost]: c.unitCost,
    [COL.adCost]: c.adPerOrder,
  }));
  const fee: FeeEstimator = (o) => Math.round(o.lines.reduce((s, l) => s + l.revenue, 0) * c.feeRate);
  return { orders: buildOrders(rows, fee), fee };
}

// ---------------------------------------------------------------------------------------------------------------------
// Phiếu lãi một đơn: tách lãi mỗi đơn của một sản phẩm thành từng khoản

export interface Slip {
  price: number;
  fee: number;
  cost: number;
  ads: number;
  /** Phần mất ở đơn hoàn/hủy chia đều cho mỗi đơn giao được. */
  returns: number;
  profit: number;
  margin: number | null;
}

export function slipOf(p: ProductProfit | undefined): Slip | null {
  if (!p || p.profit === null || p.orders === 0) return null;
  const k = 1 / p.orders;
  return {
    price: (p.revenue + p.shippingIn) * k,
    fee: p.fee * k,
    cost: p.cost * k,
    ads: p.adCost * k,
    returns: (p.returnCancelLoss + p.shipCost) * k,
    profit: p.profit * k,
    margin: p.revenue > 0 ? p.profit / p.revenue : null,
  };
}

export interface Simulation {
  before: { product: ProductProfit | undefined; slip: Slip | null; profit: number; margin: number | null; loss: number; orders: number };
  after: { product: ProductProfit | undefined; slip: Slip | null; profit: number; margin: number | null; loss: number; orders: number };
}

/** Chạy kịch bản trên tập đơn và trả phiếu lãi một đơn của sản phẩm `key` cùng tổng cả cửa hàng, trước và sau. */
export function simulate(orders: OrderProfit[], key: string, sc: Scenario, fee?: FeeEstimator): Simulation {
  const side = (os: OrderProfit[]) => {
    const s = summarize(os);
    const product = s.products.find((p) => p.key === key);
    return { product, slip: slipOf(product), profit: s.profit, margin: s.margin, loss: s.loss, orders: s.orders };
  };
  return { before: side(orders), after: side(applyScenario(orders, sc, fee)) };
}
