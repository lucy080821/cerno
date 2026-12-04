import { describe, expect, it } from "vitest";
import type { ProductProfit } from "./order-profit";
import { EMPTY_FILTER, filterProducts, fold, isFiltering, statusOf, type ProductFilter, type ProductRowLike } from "./product-filter";

const prod = (o: Partial<ProductProfit>): ProductProfit => ({
  key: "k", sku: null, name: "x", channels: ["Shopee"], quantity: 1, orders: 1, revenue: 0, cost: 0, fee: 0, adCost: 0, shipCost: 0, shippingIn: 0, profit: 10, profitPerOrder: 10,
  avgPrice: 100_000, unitCost: null, breakEvenPrice: null, missingCostOrders: 0, costMissing: false, returnCancelLoss: 0, returnCancelOrders: 0, ...o,
} as ProductProfit);
const row = (name: string, sku: string | null, p: Partial<ProductProfit> | null, catalogCost: number | null = null): ProductRowLike => ({ name, sku, product: p ? prod({ name, sku, ...p }) : null, catalogCost });

const rows = [
  row("Kem chống nắng SPF50", "KCN-05", { channels: ["Shopee", "TikTok Shop"], profitPerOrder: 57_000, avgPrice: 226_000 }),
  row("Nồi chiên không dầu", "NCD-16", { channels: ["TikTok Shop"], profit: -5, profitPerOrder: -142_000, avgPrice: 530_000 }),
  row("Bình giữ nhiệt", "BI-1", { profit: null, profitPerOrder: null, costMissing: true, missingCostOrders: 3, avgPrice: 149_000 }),
  row("Túi tote", null, { orders: 0, profit: null, profitPerOrder: null, avgPrice: null, channels: ["Shopee"] }),
  row("Chỉ trong bảng giá vốn", "CV-1", null, 20_000),
];
const f = (p: Partial<ProductFilter>): ProductFilter => ({ ...EMPTY_FILTER, ...p });
const names = (p: Partial<ProductFilter>) => filterProducts(rows, f(p)).map((r) => r.name);

describe("lọc bảng sản phẩm", () => {
  it("bỏ dấu khi tìm theo tên và theo SKU", () => {
    expect(fold("Đèn Bàn  Chống nắng")).toBe("den ban chong nang");
    expect(names({ q: "chong nang" })).toEqual(["Kem chống nắng SPF50"]);
    expect(names({ q: "ncd" })).toEqual(["Nồi chiên không dầu"]);
    expect(names({ q: "  " })).toHaveLength(5);
  });
  it("lọc theo sàn", () => {
    expect(names({ channel: "TikTok Shop" })).toEqual(["Kem chống nắng SPF50", "Nồi chiên không dầu"]);
    expect(names({ channel: "Shopee" })).toEqual(["Kem chống nắng SPF50", "Bình giữ nhiệt", "Túi tote"]);
  });
  it("lọc theo tình trạng", () => {
    expect(rows.map(statusOf)).toEqual(["profit", "loss", "missing", "onlybad", "unsold"]);
    expect(names({ status: "loss" })).toEqual(["Nồi chiên không dầu"]);
    expect(names({ status: "missing" })).toEqual(["Bình giữ nhiệt"]);
    expect(names({ status: "unsold" })).toEqual(["Chỉ trong bảng giá vốn"]);
  });
  it("lọc theo khoảng lãi mỗi đơn và giá bán; sản phẩm chưa có số không lọt vào khoảng", () => {
    expect(names({ profitMin: "0" })).toEqual(["Kem chống nắng SPF50"]);
    expect(names({ profitMax: "0" })).toEqual(["Nồi chiên không dầu"]);
    expect(names({ profitMin: "-200.000", profitMax: "60.000" })).toEqual(["Kem chống nắng SPF50", "Nồi chiên không dầu"]);
    expect(names({ priceMin: "200000", priceMax: "300000" })).toEqual(["Kem chống nắng SPF50"]);
    expect(names({ priceMin: "abc" })).toHaveLength(5); // ô sai bị bỏ qua
  });
  it("kết hợp các điều kiện", () => {
    expect(names({ channel: "TikTok Shop", priceMin: "500000" })).toEqual(["Nồi chiên không dầu"]);
    expect(names({ channel: "TikTok Shop", status: "missing" })).toEqual([]);
  });
  it("isFiltering", () => {
    expect(isFiltering(EMPTY_FILTER)).toBe(false);
    expect(isFiltering(f({ q: "a" }))).toBe(true);
    expect(isFiltering(f({ status: "loss" }), "loss")).toBe(false);
  });
});
