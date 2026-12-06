import { describe, expect, it } from "vitest";
import { SaveScenarioInput, scenarioBody } from "./scenarios";

describe("kịch bản định giá đã lưu", () => {
  it("đổi giá + giá vốn + quảng cáo thành nội dung mô phỏng đúng", () => {
    const body = scenarioBody({ key: "SKU1", productName: "Áo", deltaPct: 15, unitCost: 80, adsDeltaPct: -20 });
    expect(body.prices).toEqual([{ key: "SKU1", deltaPct: 15 }]);
    expect(body.unitCosts).toEqual([{ key: "SKU1", unitCost: 80 }]);
    expect(body.ads).toEqual([{ channel: "*", deltaPct: -20 }]);
  });

  it("bỏ qua phần không đổi (0% hoặc trống)", () => {
    const body = scenarioBody({ key: "K", productName: "", deltaPct: 0, unitCost: null, adsDeltaPct: 10 });
    expect(body.prices).toEqual([]);
    expect(body.unitCosts).toEqual([]);
    expect(body.ads).toEqual([{ channel: "*", deltaPct: 10 }]);
  });

  it("từ chối kịch bản chưa đổi gì và tên trống", () => {
    expect(SaveScenarioInput.safeParse({ name: "x", spec: { key: "K", deltaPct: 0 } }).success).toBe(false);
    expect(SaveScenarioInput.safeParse({ name: "  ", spec: { key: "K", deltaPct: 5 } }).success).toBe(false);
    expect(SaveScenarioInput.safeParse({ name: "Tăng giá", spec: { key: "K", deltaPct: 5 } }).success).toBe(true);
  });

  it("chặn giá trị ngoài khoảng cho phép (như mô phỏng)", () => {
    expect(SaveScenarioInput.safeParse({ name: "x", spec: { key: "K", deltaPct: -95 } }).success).toBe(false);
    expect(SaveScenarioInput.safeParse({ name: "x", spec: { key: "K", unitCost: -1 } }).success).toBe(false);
  });
});
