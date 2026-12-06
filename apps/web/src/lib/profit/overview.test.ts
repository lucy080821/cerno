import { describe, expect, it } from "vitest";
import type { ProductProfit, ProfitSummary } from "./order-profit";
import { moneyShares, profitByPeriod, topProducts, verdictOf } from "./overview";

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

describe("profitByPeriod", () => {
  it("trả rỗng khi không có ngày", () => {
    expect(profitByPeriod([])).toEqual({ grain: "day", rows: [] });
  });

  it("dưới 2 tuần giữ theo ngày và điền ngày trống bằng 0", () => {
    const r = profitByPeriod([
      { date: "2026-03-01", profit: 10, orders: 1 },
      { date: "2026-03-03", profit: -4, orders: 2 },
    ]);
    expect(r.grain).toBe("day");
    expect(r.rows.map((x) => [x.label, x.profit, x.orders])).toEqual([
      ["01/03", 10, 1],
      ["02/03", 0, 0],
      ["03/03", -4, 2],
    ]);
  });

  it("vài tuần thì gộp theo tuần bắt đầu thứ Hai", () => {
    // 2026-03-02 là thứ Hai.
    const r = profitByPeriod([
      { date: "2026-03-01", profit: 5 }, // Chủ nhật → tuần 23/02
      { date: "2026-03-02", profit: 7 },
      { date: "2026-03-08", profit: 3 },
      { date: "2026-03-20", profit: 1 },
    ]);
    expect(r.grain).toBe("week");
    expect(r.rows.map((x) => [x.key, x.profit])).toEqual([
      ["2026-02-23", 5],
      ["2026-03-02", 10],
      ["2026-03-09", 0],
      ["2026-03-16", 1],
    ]);
  });

  it("nhiều tháng gộp theo tháng, tổng không đổi", () => {
    const daily = Array.from({ length: 400 }, (_, i) => ({ date: new Date(Date.UTC(2025, 0, 1) + i * 86_400_000).toISOString().slice(0, 10), profit: 1, orders: 1 }));
    const r = profitByPeriod(daily);
    expect(r.grain).toBe("month");
    expect(r.rows[0].label).toBe("T1/25");
    expect(r.rows.length).toBe(14);
    expect(r.rows.reduce((n, x) => n + x.profit, 0)).toBe(400);
  });

  it("trên 3 năm gộp theo quý", () => {
    const r = profitByPeriod([
      { date: "2022-02-10", profit: 2 },
      { date: "2026-11-30", profit: 3 },
    ]);
    expect(r.grain).toBe("quarter");
    expect(r.rows[0].label).toBe("Q1/22");
    expect(r.rows[r.rows.length - 1].label).toBe("Q4/26");
    expect(r.rows.reduce((n, x) => n + x.profit, 0)).toBe(5);
  });
});
