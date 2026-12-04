import { describe, expect, it } from "vitest";
import type { Row } from "@dashboard/chart-engine";
import { COL } from "@/lib/orders/canonical";
import { buildOrders, summarize } from "./order-profit";
import { actionState, ActionInput, suggestedPriceRise, dueState, judge, measureWindows, primaryOf, scopeOf, snapshotOf, type Snapshot } from "./actions";

const line = (o: Partial<Record<string, string | number | null>>): Row => ({
  [COL.channel]: "Shopee", [COL.orderId]: "A", [COL.date]: "2026-11-02 10:00", [COL.status]: "Hoàn thành", [COL.rawStatus]: "Hoàn thành",
  [COL.sku]: "SKU1", [COL.product]: "Áo", [COL.variant]: null, [COL.quantity]: 1, [COL.revenue]: 100_000, [COL.netRevenue]: 100_000,
  [COL.orders]: 1, [COL.cancelledOrders]: 0, [COL.platformFee]: 10_000, [COL.province]: null, [COL.payment]: null,
  [COL.discount]: null, [COL.shippingFee]: null, [COL.cost]: 40_000, [COL.adCost]: 10_000, ...o,
});
const snap = (o: Partial<Snapshot> = {}): Snapshot => ({ from: "a", to: "b", scope: "product", orders: 10, profitPerOrder: 5_000, margin: 0.05, avgPrice: 100_000, adPerOrder: 10_000, returnCancelRate: 0.1, thinRate: 0.2, ...o });

describe("snapshot", () => {
  const rows = [line({ [COL.orderId]: "A" }), line({ [COL.orderId]: "B" }), line({ [COL.orderId]: "C", [COL.status]: "Đã hủy", [COL.netRevenue]: 0, [COL.cost]: 0, [COL.platformFee]: null })];
  const s = summarize(buildOrders(rows));
  it("sản phẩm: lãi mỗi đơn, biên lãi, giá TB, quảng cáo mỗi đơn", () => {
    const x = snapshotOf(s, "product", "SKU1", { from: "2026-11-01", to: "2026-11-14" });
    expect(x.orders).toBe(2);
    // Hai đơn giao được lãi 40.000 mỗi đơn (100.000 − 10.000 − 40.000 − 10.000), trừ 10.000 quảng cáo mất ở đơn hủy C: 70.000 / 2 đơn.
    expect(x.profitPerOrder).toBe(35_000);
    expect(x.margin).toBeCloseTo(0.35, 9);
    expect(x.avgPrice).toBe(100_000);
    expect(x.adPerOrder).toBe(10_000);
  });
  it("sản phẩm không có đơn thì rỗng, không ném lỗi", () => {
    const x = snapshotOf(s, "product", "KHONG", { from: "a", to: "b" });
    expect(x.orders).toBe(0);
    expect(x.profitPerOrder).toBeNull();
  });
  it("cửa hàng: tỷ lệ hoàn + hủy tính trên mọi đơn", () => {
    const x = snapshotOf(s, "store", null, { from: "a", to: "b" });
    expect(x.returnCancelRate).toBeCloseTo(1 / 3, 9);
    expect(x.orders).toBe(3);
  });
});

describe("khoảng đo", () => {
  it("N ngày trước và sau, bỏ ngày làm", () => {
    const w = measureWindows("2026-11-15", 7);
    expect(w.before).toEqual({ from: "2026-11-08", to: "2026-11-14" });
    expect(w.after).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(w.measureAfter).toBe("2026-11-23");
  });
  it("chỉ đo khi đã qua khoảng sau và dữ liệu phủ tới đó", () => {
    const after = { from: "2026-11-16", to: "2026-11-22" };
    expect(dueState(after, "2026-11-22", "2026-11-22")).toBe("wait_date");
    expect(dueState(after, "2026-11-23", "2026-11-20")).toBe("wait_data");
    expect(dueState(after, "2026-11-23", "2026-11-22")).toBe("ready");
    expect(dueState(after, "2026-11-23", null)).toBe("wait_data");
    // Chờ quá 14 ngày mà vẫn không có dữ liệu mới thì đo luôn (ra "chưa đủ dữ liệu").
    expect(dueState(after, "2026-12-07", "2026-11-20")).toBe("ready");
  });
});

describe("phán xét trước/sau", () => {
  it("lãi mỗi đơn tăng là tốt hơn, giảm là tệ hơn, gần như bằng là không đổi", () => {
    expect(judge("loss_product", snap({ profitPerOrder: -3_000 }), snap({ profitPerOrder: 2_000 })).verdict).toBe("better");
    expect(judge("loss_product", snap({ profitPerOrder: 5_000 }), snap({ profitPerOrder: 1_000 })).verdict).toBe("worse");
    expect(judge("loss_product", snap({ profitPerOrder: 5_000 }), snap({ profitPerOrder: 5_500 })).verdict).toBe("same");
  });
  it("tỷ lệ hoàn hủy giảm là tốt hơn", () => {
    expect(judge("returns", snap({ returnCancelRate: 0.2 }), snap({ returnCancelRate: 0.1 })).verdict).toBe("better");
    expect(judge("returns", snap({ returnCancelRate: 0.1 }), snap({ returnCancelRate: 0.11 })).verdict).toBe("same");
  });
  it("quá ít đơn hoặc thiếu số thì không kết luận", () => {
    expect(judge("loss_product", snap({ orders: 2 }), snap()).verdict).toBe("insufficient");
    expect(judge("loss_product", snap(), snap({ orders: 1 })).verdict).toBe("insufficient");
    expect(judge("loss_product", snap({ profitPerOrder: null }), snap()).verdict).toBe("insufficient");
    expect(judge("loss_product", snap(), snap({ profitPerOrder: null })).diff).toBeNull();
  });
  it("chỉ số chính theo loại việc", () => {
    expect(primaryOf("thin").metric).toBe("thinRate");
    expect(primaryOf("whatif_price").metric).toBe("profitPerOrder");
    expect(scopeOf("loss_product", "SKU1")).toBe("product");
    expect(scopeOf("whatif_ads", "SKU1")).toBe("store");
    expect(scopeOf("returns", null)).toBe("store");
  });
});

describe("trạng thái hiển thị và đầu vào", () => {
  it("trạng thái", () => {
    expect(actionState({ measureDays: null, result: null })).toBe("done");
    expect(actionState({ measureDays: 14, result: null })).toBe("waiting");
    expect(actionState({ measureDays: 14, result: { after: snap(), judgement: { verdict: "better", metric: "profitPerOrder", before: 1, after: 2, diff: 1 } } })).toBe("better");
  });
  it("kiểm đầu vào API", () => {
    expect(ActionInput.safeParse({ source: "todo", kind: "loss_product", todoKey: "loss:SKU1", days: 14 }).success).toBe(true);
    expect(ActionInput.safeParse({ source: "todo", kind: "loss_product" }).success).toBe(false);
    expect(ActionInput.safeParse({ source: "todo", kind: "whatif_price", todoKey: "x" }).success).toBe(false);
    expect(ActionInput.safeParse({ source: "whatif", kind: "whatif_price", subjectKey: "SKU1", plan: { deltaPct: 10 } }).success).toBe(true);
    expect(ActionInput.safeParse({ source: "whatif", kind: "whatif_price", subjectKey: "SKU1" }).success).toBe(false);
    expect(ActionInput.safeParse({ source: "whatif", kind: "loss_product", plan: {} }).success).toBe(false);
    expect(ActionInput.safeParse({ source: "todo", kind: "loss_product", todoKey: "a", days: 10 }).success).toBe(false);
    expect(ActionInput.safeParse({ source: "whatif", kind: "whatif_price", plan: { deltaPct: 5000 } }).success).toBe(false);
  });
});

describe("gợi ý tăng giá", () => {
  it("tới giá hòa vốn cộng 5 điểm %, trong khoảng 5%..100%", () => {
    expect(suggestedPriceRise(100_000, 110_000)).toBe(15);
    expect(suggestedPriceRise(100_000, 100_000)).toBe(5);
    expect(suggestedPriceRise(100_000, 500_000)).toBe(100);
    expect(suggestedPriceRise(null, 110_000)).toBe(10);
    expect(suggestedPriceRise(100_000, undefined)).toBe(10);
  });
});
