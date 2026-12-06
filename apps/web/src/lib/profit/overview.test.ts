import { describe, expect, it } from "vitest";
import type { ProductProfit, ProfitSummary } from "./order-profit";
import { moneyShares, topProducts, verdictOf } from "./overview";

const base = { revenue: 1000, cost: 500, fee: 200, adCost: 50, profit: 250, margin: 0.25 } as unknown as ProfitSummary;

describe("verdictOf", () => {
  it("lỗ khi lãi âm", () => expect(verdictOf({ ...base, profit: -10, margin: -0.01 } as ProfitSummary)).toBe("loss"));
  it("lãi mỏng khi biên dưới ngưỡng", () => expect(verdictOf({ ...base, margin: 0.03 } as ProfitSummary)).toBe("thin"));
  it("đang lãi khi biên đủ, và cũng khi chưa có biên", () => {
    expect(verdictOf(base)).toBe("ok");
    expect(verdictOf({ ...base, margin: null } as ProfitSummary)).toBe("ok");
  });
});

describe("moneyShares", () => {
  it("chia doanh thu thành giá vốn, phí, quảng cáo, lãi và phần còn lại", () => {
    const m = moneyShares(base)!;
    expect(m.cost).toBeCloseTo(0.5);
    expect(m.fee).toBeCloseTo(0.2);
    expect(m.ads).toBeCloseTo(0.05);
    expect(m.profit).toBeCloseTo(0.25);
    expect(m.other).toBeCloseTo(0);
  });
  it("không có doanh thu thì không chia", () => {
    expect(moneyShares({ ...base, revenue: 0 } as ProfitSummary)).toBeNull();
  });
});

describe("topProducts", () => {
  const p = (name: string, profit: number | null, orders = 3) => ({ key: name, name, profit, orders }) as unknown as ProductProfit;
  it("sắp sản phẩm lãi giảm dần, lỗ tăng dần, bỏ sản phẩm chưa có lãi", () => {
    const r = topProducts([p("A", 100), p("B", 500), p("C", -50), p("D", -300), p("E", null), p("F", 200, 0)], 2);
    expect(r.up.map((x) => x.name)).toEqual(["B", "A"]);
    expect(r.down.map((x) => x.name)).toEqual(["D", "C"]);
  });
});

import { cumulativeProfit } from "./overview";

describe("cumulativeProfit", () => {
  it("cộng dồn theo đúng thứ tự ngày, bất kể thứ tự đầu vào", () => {
    const r = cumulativeProfit([
      { date: "2026-11-02", profit: -50 },
      { date: "2026-11-01", profit: 100 },
      { date: "2026-11-03", profit: 30 },
    ]);
    expect(r.map((x) => x.value)).toEqual([100, 50, 80]);
    expect(r.map((x) => x.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
  });
});
