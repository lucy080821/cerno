import { describe, expect, it } from "vitest";
import { DEFAULT_AD_BENCH } from "./ad-verdict";
import { planScale, poissonBounds, TEST_MULTIPLE, type ScaleRow } from "./ad-scale";

// Biên lãi 30% → ROAS hòa vốn 3,33×. Giá trị đơn 200.000đ → chi phí hòa vốn một đơn 60.000đ, thử một sản phẩm ~180.000đ.
const bench = DEFAULT_AD_BENCH;
const row = (name: string, spend: number, conv: number, aov = 200_000, clicks = 0): ScaleRow => ({ name, platform: "Meta", spend, clicks, conversions: conv, revenue: conv * aov });

describe("poissonBounds", () => {
  it("0 đơn: cận trên ~2,3", () => {
    expect(poissonBounds(0)).toEqual({ low: 0, high: Math.log(10) });
  });
  it("cận bao quanh số đếm và hẹp dần khi nhiều đơn", () => {
    const a = poissonBounds(4);
    const b = poissonBounds(100);
    expect(a.low).toBeLessThan(4);
    expect(a.high).toBeGreaterThan(4);
    expect((b.high - b.low) / 100).toBeLessThan((a.high - a.low) / 4);
    // So với giá trị chuẩn: cận trên 90% một phía của 4 là ~7,99, cận dưới ~1,97.
    expect(a.high).toBeCloseTo(7.99, 0);
    expect(a.low).toBeCloseTo(1.97, 0);
  });
});

describe("planScale", () => {
  it("phân loại thắng, thua, đang thử và gợi ý dồn tiền", () => {
    const p = planScale(
      [
        row("Kem chống nắng", 1_000_000, 40), // ROAS 8×, nhiều đơn → thắng
        row("Áo thun", 400_000, 0), // 0 đơn, chi > 2,3 × 60k → thua
        row("Bình nước", 500_000, 2), // ROAS 0,8× với 2 đơn: cận trên vẫn dưới 3,33 → thua
        row("Son", 80_000, 1), // ROAS 2,5×, mới 1 đơn → đang thử
      ],
      bench,
      { days: 14 },
    );
    const st = Object.fromEntries(p.items.map((i) => [i.name, i.status]));
    expect(p.mode).toBe("roas");
    expect(st).toEqual({ "Kem chống nắng": "winner", "Áo thun": "loser", "Bình nước": "loser", Son: "testing" });
    expect(p.advice.headline).toBe("focus");
    expect(p.advice.breakEvenCpa).toBeCloseTo(60_000, 0);
    expect(p.advice.testCost).toBeCloseTo(60_000 * TEST_MULTIPLE, 0);
    const alloc = Object.fromEntries(p.advice.allocation.map((a) => [a.name, a.daily]));
    expect(alloc["Áo thun"]).toBe(0);
    expect(alloc["Bình nước"]).toBe(0);
    expect(alloc["Kem chống nắng"]).toBeGreaterThan(alloc["Son"]);
    // Tổng phân bổ đúng bằng ngân sách mỗi ngày.
    const sum = p.advice.allocation.reduce((n, a) => n + a.daily, 0);
    expect(sum).toBeCloseTo(p.advice.dailyBudget, 3);
    expect(p.items.find((i) => i.name === "Son")!.needMore).toBeGreaterThan(0);
  });

  it("chưa có sản phẩm thắng và rải mỏng → cảnh báo, giới hạn số sản phẩm thử cùng lúc", () => {
    // 8 sản phẩm, mỗi cái chi ~5.000đ/ngày trong 14 ngày: không cái nào đủ tiền để biết.
    const rows = Array.from({ length: 8 }, (_, i) => row(`SP ${i + 1}`, 70_000, i % 3 === 0 ? 1 : 0));
    const p = planScale(rows, bench, { days: 14 });
    expect(p.items.every((i) => i.status === "testing")).toBe(true);
    expect(p.items.every((i) => i.needMore !== null && i.needMore > 0)).toBe(true);
    expect(p.advice.headline).toBe("too_thin");
    // 40.000đ/ngày × 7 ngày / 180.000đ mỗi lượt thử = 1 sản phẩm cùng lúc.
    expect(p.advice.maxTests).toBe(1);
    expect(p.advice.allocation.filter((a) => a.daily > 0)).toHaveLength(1);
    // Ưu tiên sản phẩm đã có đơn.
    expect(p.advice.allocation.find((a) => a.daily > 0)!.name).toBe("SP 1");
  });

  it("ngân sách lớn hơn thì thử được nhiều sản phẩm hơn", () => {
    const rows = Array.from({ length: 6 }, (_, i) => row(`SP ${i + 1}`, 50_000, 0));
    const p = planScale(rows, bench, { days: 7, dailyBudget: 160_000 });
    expect(p.advice.maxTests).toBe(6);
  });

  it("sát hòa vốn: chi thêm nhiều vẫn không tách được", () => {
    // ROAS đúng bằng 3,33×.
    const p = planScale([row("A", 600_000, 10, 200_000)], bench, { days: 7 });
    expect(p.items[0].status).toBe("breakeven");
  });

  it("không có cột doanh thu: so tỷ lệ chuyển đổi với mức chuẩn", () => {
    const p = planScale(
      [
        { name: "Tốt", platform: "", spend: 500_000, clicks: 1000, conversions: 60, revenue: null }, // 6% > 2%
        { name: "Kém", platform: "", spend: 500_000, clicks: 1000, conversions: 3, revenue: null }, // 0,3%
      ],
      bench,
      { days: 7 },
    );
    expect(p.mode).toBe("cvr");
    expect(p.items.map((i) => i.status)).toEqual(["winner", "loser"]);
  });

  it("thiếu cột chuyển đổi: không kết luận", () => {
    const p = planScale([{ name: "A", platform: "", spend: 100, clicks: 10, conversions: null, revenue: null }], bench, { days: 7 });
    expect(p.mode).toBeNull();
    expect(p.advice.headline).toBe("no_data");
  });
});
