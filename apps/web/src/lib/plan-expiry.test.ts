import { describe, expect, it } from "vitest";
import { effectivePlan } from "./plan";

const now = new Date("2026-12-10T00:00:00Z");

describe("effectivePlan", () => {
  it("gói trả phí còn hạn thì giữ nguyên", () => {
    expect(effectivePlan("paid", "2027-01-05T00:00:00Z", now)).toBe("paid");
  });
  it("gói trả phí đã quá hạn thì về miễn phí", () => {
    expect(effectivePlan("paid", "2026-12-09T23:00:00Z", now)).toBe("free");
  });
  it("nâng cấp thủ công cũ (không có hạn) vẫn là trả phí", () => {
    expect(effectivePlan("paid", null, now)).toBe("paid");
  });
  it("gói miễn phí hoặc giá trị lạ thì là miễn phí", () => {
    expect(effectivePlan("free", null, now)).toBe("free");
    expect(effectivePlan(undefined, undefined, now)).toBe("free");
  });
});
