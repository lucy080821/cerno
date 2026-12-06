import { describe, expect, it } from "vitest";
import { buildLeaks, LEAK_TOP } from "./leaks";
import type { ProductProfit, ProfitSummary, ReasonStat } from "./order-profit";

const product = (p: Partial<ProductProfit> & { key: string }): ProductProfit => ({
  sku: null, name: p.key, channels: ["Shopee"], quantity: 1, orders: 5, revenue: 1000, cost: 300, fee: 100, adCost: 0, shipCost: 0,
  shippingIn: 0, returnCancelLoss: 0, returnCancelOrders: 0, profit: 600, profitPerOrder: 120, avgPrice: 200, unitCost: 60,
  breakEvenPrice: 150, missingCostOrders: 0, costMissing: false, ...p,
});

function summary(over: Partial<ProfitSummary>): ProfitSummary {
  return {
    orders: 0, computable: 0, missingCost: 0, profitable: 0, loss: 0, thin: 0, returned: 0, cancelled: 0, feeEstimated: 0, shipEstimated: 0,
    revenue: 0, allRevenue: 0, fee: 0, cost: 0, adCost: 0, shipCost: 0, shippingIn: 0, profit: 0, lossAmount: 0, avgProfit: null, margin: null,
    returnLoss: 0, cancelLoss: 0, badOrders: { fee: 0, adCost: 0, shipCost: 0 }, histogram: [], daily: [], channels: [], reasons: [],
    products: [], dateMin: null, dateMax: null, ...over,
  };
}

describe("buildLeaks", () => {
  it("tổng tiền mất bằng tổng các nguyên nhân (mỗi đơn lỗ chỉ một nguyên nhân, không cộng trùng)", () => {
    const reasons: ReasonStat[] = [
      { reason: "return", orders: 3, amount: -450 },
      { reason: "ads", orders: 2, amount: -300 },
      { reason: "cost", orders: 1, amount: -50 },
    ];
    const out = buildLeaks(summary({ loss: 6, reasons, lossAmount: -800 }));
    expect(out.lossTotal).toBe(800);
    expect(out.lossOrders).toBe(6);
    expect(out.reasons.map((r) => r.reason)).toEqual(["return", "ads", "cost"]);
    expect(out.reasons[0].amount).toBe(450);
  });

  it("chỉ lấy sản phẩm lỗ có đủ đơn, xếp mất nhiều nhất trước và giới hạn số dòng", () => {
    const products = [
      product({ key: "A", profit: -100, orders: 4 }),
      product({ key: "B", profit: -900, orders: 6 }),
      product({ key: "C", profit: -500, orders: 2 }), // ít đơn hơn ngưỡng xu hướng: bỏ
      product({ key: "D", profit: 300 }),
      product({ key: "E", profit: null }),
      ...Array.from({ length: 6 }, (_, i) => product({ key: `F${i}`, profit: -10 - i, orders: 3 })),
    ];
    const out = buildLeaks(summary({ products }));
    expect(out.products.length).toBe(LEAK_TOP);
    expect(out.products[0].key).toBe("B");
    expect(out.products.some((p) => p.key === "C")).toBe(false);
    expect(out.products.every((p) => p.profit < 0)).toBe(true);
  });

  it("quảng cáo ăn ≥ 60% phần còn lại thì nằm trong danh sách, phần còn lại thì không", () => {
    // gross = revenue + shippingIn - fee - cost - shipCost = 1000 - 100 - 300 = 600; quảng cáo 400 = 67%
    const heavy = product({ key: "H", adCost: 400, profit: 200 });
    // gross 600, quảng cáo 100 = 17%
    const light = product({ key: "L", adCost: 100, profit: 500 });
    const out = buildLeaks(summary({ products: [heavy, light] }));
    expect(out.adHeavy.map((p) => p.key)).toEqual(["H"]);
    expect(out.adHeavy[0].adPerOrder).toBe(80);
    expect(out.adHeavy[0].grossPerOrder).toBe(120);
  });

  it("đơn thiếu giá vốn không được cộng vào tổng tiền mất mà đếm riêng", () => {
    const out = buildLeaks(summary({ missingCost: 7, reasons: [], lossAmount: 0 }));
    expect(out.lossTotal).toBe(0);
    expect(out.unknownOrders).toBe(7);
  });
});
