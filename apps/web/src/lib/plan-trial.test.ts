import { afterEach, describe, expect, it } from "vitest";
import { effectivePlan, trialUntil } from "./plan";

describe("đợt dùng thử gói Trả phí cho mọi workspace", () => {
  afterEach(() => {
    delete process.env.TRIAL_ALL_PAID_UNTIL;
  });

  it("đọc ngày, hết hạn cuối ngày giờ Việt Nam", () => {
    expect(trialUntil({ TRIAL_ALL_PAID_UNTIL: "2027-01-31" })?.toISOString()).toBe("2027-01-31T16:59:59.000Z");
    expect(trialUntil({ TRIAL_ALL_PAID_UNTIL: "" })).toBeNull();
    expect(trialUntil({ TRIAL_ALL_PAID_UNTIL: "off" })).toBeNull();
    expect(trialUntil({})).toBeNull();
  });

  it("đang trong đợt thì gói Miễn phí và gói hết hạn đều là Trả phí", () => {
    process.env.TRIAL_ALL_PAID_UNTIL = "2027-01-31";
    const now = new Date("2027-01-31T16:00:00Z"); // 23 giờ ngày 31/01 giờ VN
    expect(effectivePlan("free", null, now)).toBe("paid");
    expect(effectivePlan(undefined, null, now)).toBe("paid");
    expect(effectivePlan("paid", "2026-12-01T00:00:00Z", now)).toBe("paid");
  });

  it("qua ngày thì về như cũ", () => {
    process.env.TRIAL_ALL_PAID_UNTIL = "2027-01-31";
    const after = new Date("2027-01-31T17:00:01Z"); // 00:00:01 ngày 01/02 giờ VN
    expect(effectivePlan("free", null, after)).toBe("free");
    expect(effectivePlan("paid", null, after)).toBe("paid");
  });
});
