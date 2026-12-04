import { describe, expect, it } from "vitest";
import type { Row } from "@dashboard/chart-engine";
import { COL } from "@/lib/orders/canonical";
import { buildOrders, summarize, type FeeEstimator } from "./order-profit";
import { applyScenario, priceForMargin, runScenario } from "./simulate";

const line = (o: Partial<Record<string, string | number | null>>): Row => ({
  [COL.channel]: "Shopee", [COL.orderId]: "A", [COL.date]: "2026-11-02 10:00", [COL.status]: "Hoàn thành", [COL.rawStatus]: "Hoàn thành",
  [COL.sku]: "SKU1", [COL.product]: "Áo", [COL.variant]: null, [COL.quantity]: 1, [COL.revenue]: 100_000, [COL.netRevenue]: 100_000,
  [COL.orders]: 1, [COL.cancelledOrders]: 0, [COL.platformFee]: null, [COL.province]: null, [COL.payment]: null,
  [COL.discount]: null, [COL.shippingFee]: null, [COL.cost]: 40_000, [COL.adCost]: null, ...o,
});

// Phí ước tính kiểu Shopee đơn giản: 10% giá trị + 3.000đ mỗi đơn.
const fee: FeeEstimator = (o) => Math.round(o.lines.reduce((n, l) => n + l.gross, 0) * 0.1 + 3_000);

const rows = (): Row[] => [
  line({ [COL.orderId]: "A", [COL.adCost]: 10_000 }),
  line({ [COL.orderId]: "B", [COL.adCost]: 10_000 }),
  line({ [COL.orderId]: "C", [COL.sku]: "SKU2", [COL.product]: "Quần", [COL.netRevenue]: 200_000, [COL.revenue]: 200_000, [COL.cost]: 90_000 }),
  line({ [COL.orderId]: "D", [COL.status]: "Đã hủy", [COL.netRevenue]: 0, [COL.cost]: 0, [COL.adCost]: 5_000 }),
];

describe("mô phỏng", () => {
  it("không có kịch bản thì trả lại đúng các đơn", () => {
    const orders = buildOrders(rows(), fee);
    expect(applyScenario(orders, {}, fee)).toBe(orders);
  });

  it("không làm thay đổi đơn gốc", () => {
    const orders = buildOrders(rows(), fee);
    const before = JSON.stringify(orders);
    applyScenario(orders, { prices: [{ key: "SKU1", deltaPct: 20 }], ads: [{ channel: "*", deltaPct: -100 }], unitCosts: [{ key: "SKU1", unitCost: 1 }] }, fee);
    expect(JSON.stringify(orders)).toBe(before);
  });

  it("tăng giá 10%: doanh thu, phí ước tính và lãi đổi đúng", () => {
    const orders = buildOrders(rows(), fee);
    const after = buildOrders(
      rows().map((r) => (r[COL.sku] === "SKU1" && r[COL.status] === "Hoàn thành" ? { ...r, [COL.netRevenue]: 110_000, [COL.revenue]: 110_000 } : r)),
      fee,
    );
    // Kết quả mô phỏng phải bằng kết quả dựng lại từ dữ liệu có giá mới.
    const sim = summarize(applyScenario(orders, { prices: [{ key: "SKU1", deltaPct: 10 }] }, fee));
    const real = summarize(after);
    expect(sim.profit).toBeCloseTo(real.profit, 6);
    expect(sim.revenue).toBeCloseTo(real.revenue, 6);
    expect(sim.fee).toBeCloseTo(real.fee, 6);
  });

  it("phí ghi trong file co giãn theo doanh thu", () => {
    const orders = buildOrders([line({ [COL.platformFee]: 20_000 })]);
    const [o] = applyScenario(orders, { prices: [{ key: "SKU1", deltaPct: 50 }] });
    expect(o.revenue).toBe(150_000);
    expect(o.fee).toBe(30_000);
    expect(o.feeEstimated).toBe(false);
  });

  it("đơn hủy không đổi giá nhưng vẫn đổi quảng cáo", () => {
    const orders = buildOrders(rows(), fee);
    const out = applyScenario(orders, { prices: [{ key: "SKU1", deltaPct: 100 }], ads: [{ channel: "Shopee", deltaPct: -100 }] }, fee);
    const cancelled = out.find((o) => o.id === "D")!;
    expect(cancelled.revenue).toBe(0);
    expect(cancelled.adCost).toBe(0);
    expect(cancelled.profit).toBe(0);
  });

  it("đặt giá vốn cho sản phẩm thiếu giá vốn thì đơn có lãi", () => {
    const orders = buildOrders([line({ [COL.cost]: null, [COL.quantity]: 2, [COL.netRevenue]: 100_000 })]);
    expect(orders[0].profit).toBeNull();
    const [o] = applyScenario(orders, { unitCosts: [{ key: "SKU1", unitCost: 30_000 }] });
    expect(o.cost).toBe(60_000);
    expect(o.profit).toBe(40_000);
  });

  it("runScenario so sánh trước/sau và theo sản phẩm", () => {
    const orders = buildOrders(rows(), fee);
    const r = runScenario(orders, { prices: [{ key: "SKU1", deltaPct: 10 }] }, fee);
    expect(r.after.profit).toBeGreaterThan(r.before.profit);
    expect(r.products).toHaveLength(1);
    expect(r.products[0].after.avgPrice).toBeCloseTo(110_000, 6);
    expect(r.products[0].before.avgPrice).toBe(100_000);
  });

  it("quảng cáo −100% bỏ hết chi phí quảng cáo", () => {
    const orders = buildOrders(rows(), fee);
    const s = summarize(applyScenario(orders, { ads: [{ channel: "*", deltaPct: -100 }] }, fee));
    expect(s.adCost).toBe(0);
  });
});

describe("giá để đạt biên lãi mục tiêu", () => {
  it("tìm đúng giá: biên lãi sau khi đổi giá đạt mục tiêu", () => {
    const orders = buildOrders(rows(), fee);
    const r = priceForMargin(orders, "SKU1", 0.3, fee);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.margin).toBeGreaterThanOrEqual(0.3 - 1e-6);
    expect(r.margin).toBeLessThan(0.3 + 0.005);
    // Kiểm bằng cách áp giá đó rồi tính lại độc lập.
    const p = summarize(applyScenario(orders, { prices: [{ key: "SKU1", deltaPct: r.deltaPct }] }, fee)).products.find((x) => x.key === "SKU1")!;
    expect(p.profit! / p.revenue).toBeCloseTo(r.margin, 9);
    expect(r.price).toBeCloseTo(100_000 * (1 + r.deltaPct / 100), 4);
  });

  it("nghiệm khớp công thức giải tay (phí 10% + 3.000, vốn 40.000, quảng cáo 10.000)", () => {
    const orders = buildOrders(rows(), fee);
    // Mỗi đơn SKU1 giao được: lãi = P − (0,1P + 3.000) − 40.000 − 10.000 = 0,9P − 53.000. Hai đơn (A, B) cộng 5.000 quảng cáo mất ở đơn hủy D
    // (không đổi theo giá). Biên 25%: 1,8P − 106.000 − 5.000 = 0,25 × 2P ⇒ 1,3P = 111.000 ⇒ P = 85.384,6…
    const r = priceForMargin(orders, "SKU1", 0.25, fee);
    expect(r.ok && r.price).toBeCloseTo(85_384.6, -1);
  });

  it("báo thiếu giá vốn, không có dữ liệu, không đạt được", () => {
    const missing = buildOrders([line({ [COL.cost]: null })]);
    expect(priceForMargin(missing, "SKU1", 0.2)).toEqual({ ok: false, reason: "unknown_cost" });
    expect(priceForMargin(buildOrders(rows()), "KHONG-CO", 0.2)).toEqual({ ok: false, reason: "no_data" });
    // Phí 95% giá trị: không giá nào đạt biên 50%.
    const heavy: FeeEstimator = (o) => Math.round(o.lines.reduce((n, l) => n + l.gross, 0) * 0.95);
    expect(priceForMargin(buildOrders(rows(), heavy), "SKU1", 0.5, heavy)).toEqual({ ok: false, reason: "unreachable" });
  });

  it("giới hạn biên lãi mục tiêu vào 1%..90%", () => {
    const orders = buildOrders(rows());
    const r = priceForMargin(orders, "SKU1", 5);
    expect(!r.ok || r.margin <= 0.9 + 0.005).toBe(true);
  });
});
