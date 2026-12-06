import { describe, expect, it } from "vitest";
import { summarize } from "@/lib/profit/order-profit";
import { CUSTOM_KEY, SAMPLE_PRODUCTS, customOrders, sampleFee, sampleOrders, simulate, slipOf } from "./sample-shop";

describe("shop mẫu của trang giới thiệu", () => {
  const orders = sampleOrders();
  const s = summarize(orders);

  it("tất định và đủ đơn", () => {
    expect(orders.length).toBe(SAMPLE_PRODUCTS.reduce((n, p) => n + p.orders, 0));
    expect(summarize(sampleOrders()).profit).toBe(s.profit);
  });

  it("phiếu lãi một đơn cộng lại khớp lãi mỗi đơn", () => {
    for (const p of s.products) {
      const sl = slipOf(p)!;
      expect(sl.price - sl.fee - sl.cost - sl.ads - sl.returns).toBeCloseTo(sl.profit, 6);
      expect(sl.profit).toBeCloseTo(p.profitPerOrder!, 6);
    }
  });

  it("có sản phẩm lãi tốt và sản phẩm đang lỗ để thử", () => {
    const per = Object.fromEntries(s.products.map((p) => [p.key, p.profitPerOrder!]));
    expect(per["KCN-50"]).toBeGreaterThan(20_000);
    expect(per["TN-TWS"]).toBeLessThan(0);
    expect(s.profit).toBeGreaterThan(0);
  });

  it("tăng giá sản phẩm lỗ làm lãi mỗi đơn tăng, phí sàn tính lại theo giá mới", () => {
    const r = simulate(orders, "TN-TWS", { prices: [{ key: "TN-TWS", deltaPct: 20 }] }, sampleFee);
    expect(r.after.slip!.profit).toBeGreaterThan(r.before.slip!.profit);
    expect(r.after.slip!.fee).toBeGreaterThan(r.before.slip!.fee);
    expect(r.after.profit).toBeGreaterThan(r.before.profit);
  });

  it("số của bạn: một đơn = giá − phí − vốn − quảng cáo", () => {
    const { orders: os } = customOrders({ price: 200_000, unitCost: 100_000, feeRate: 0.2, adPerOrder: 20_000 });
    const sl = slipOf(summarize(os).products.find((p) => p.key === CUSTOM_KEY))!;
    expect(sl.profit).toBe(40_000);
  });
});
