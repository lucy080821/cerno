import { describe, expect, it } from "vitest";
import { compareProducts, previousRange } from "./compare";
import type { ProductProfit } from "./order-profit";

const p = (key: string, profit: number | null, orders = 10, per: number | null = null): ProductProfit => ({
  key, sku: null, name: `SP ${key}`, channels: ["Shopee"], quantity: orders, orders, revenue: 0, cost: 0, fee: 0, adCost: 0, shipCost: 0,
  shippingIn: 0, returnCancelLoss: 0, returnCancelOrders: 0, profit, profitPerOrder: per ?? (profit === null ? null : profit / orders),
  avgPrice: null, unitCost: null, breakEvenPrice: null, missingCostOrders: 0, costMissing: false,
});

describe("compareProducts", () => {
  it("phân loại tốt/xấu/không đổi/mới/ngừng bán và xếp xấu nhất lên đầu", () => {
    const cur = [p("A", 1000), p("B", 2000), p("C", 5000), p("D", 300)];
    const prev = [p("A", 6000), p("B", 1900), p("C", 4000), p("E", 800)];
    const rows = compareProducts(cur, prev);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by.A.trend).toBe("worse");
    expect(by.A.delta).toBe(-5000);
    expect(by.B.trend).toBe("same"); // +100 nhỏ hơn 500 đồng và 10%
    expect(by.C.trend).toBe("better");
    expect(by.D.trend).toBe("new");
    expect(by.E.trend).toBe("gone");
    expect(rows[0].key).toBe("A");
  });

  it("không so được (thiếu lãi một bên) thì trend = unknown và delta = null", () => {
    const rows = compareProducts([p("X", null)], [p("X", 500)]);
    expect(rows[0].trend).toBe("unknown");
    expect(rows[0].delta).toBeNull();
  });

  it("ngưỡng thay đổi theo phần trăm khi lãi kỳ trước lớn", () => {
    // kỳ trước 100.000: 10% = 10.000; +8.000 không đủ, +12.000 thì đủ
    expect(compareProducts([p("K", 108_000)], [p("K", 100_000)])[0].trend).toBe("same");
    expect(compareProducts([p("K", 112_000)], [p("K", 100_000)])[0].trend).toBe("better");
  });
});

describe("previousRange", () => {
  it("lùi đúng bằng số ngày, gồm cả hai đầu", () => {
    expect(previousRange("2026-11-01", "2026-11-30")).toEqual({ from: "2026-10-02", to: "2026-10-31" });
    expect(previousRange("2026-12-06", "2026-12-06")).toEqual({ from: "2026-12-05", to: "2026-12-05" });
  });
});
