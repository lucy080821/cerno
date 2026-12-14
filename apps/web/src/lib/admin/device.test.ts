import { describe, expect, it } from "vitest";
import { deviceDecision } from "./device";

const base = { boundFactorId: null as string | null, windowOpen: false, verifiedFactorIds: [] as string[], aal2Fresh: false };
describe("deviceDecision", () => {
  it("chưa gắn và không có cửa sổ: từ chối dù tự đăng ký TOTP", () => {
    expect(deviceDecision(base).kind).toBe("need_approval");
    expect(deviceDecision({ ...base, verifiedFactorIds: ["x"], aal2Fresh: true }).kind).toBe("need_approval");
  });
  it("trong cửa sổ: đăng ký → xác nhận → gắn", () => {
    expect(deviceDecision({ ...base, windowOpen: true }).kind).toBe("need_enroll");
    expect(deviceDecision({ ...base, windowOpen: true, verifiedFactorIds: ["a"] })).toEqual({ kind: "need_mfa", factorId: "a" });
    expect(deviceDecision({ ...base, windowOpen: true, verifiedFactorIds: ["a"], aal2Fresh: true })).toEqual({ kind: "bind", factorId: "a" });
  });
  it("trong cửa sổ mà đã có 2 yếu tố thì từ chối", () => {
    expect(deviceDecision({ ...base, windowOpen: true, verifiedFactorIds: ["a", "b"], aal2Fresh: true }).kind).toBe("need_approval");
  });
  it("đã gắn: đúng yếu tố và còn hạn thì vào", () => {
    expect(deviceDecision({ ...base, boundFactorId: "a", verifiedFactorIds: ["a"], aal2Fresh: true }).kind).toBe("ok");
    expect(deviceDecision({ ...base, boundFactorId: "a", verifiedFactorIds: ["a"] })).toEqual({ kind: "need_mfa", factorId: "a" });
  });
  it("đã gắn: có yếu tố lạ hoặc mất yếu tố thì từ chối", () => {
    expect(deviceDecision({ ...base, boundFactorId: "a", verifiedFactorIds: ["a", "evil"], aal2Fresh: true }).kind).toBe("need_approval");
    expect(deviceDecision({ ...base, boundFactorId: "a", verifiedFactorIds: ["evil"], aal2Fresh: true }).kind).toBe("need_approval");
    expect(deviceDecision({ ...base, boundFactorId: "a", verifiedFactorIds: [], windowOpen: true }).kind).toBe("need_approval");
  });
  it("cửa sổ mở không làm yếu đi admin đã gắn thiết bị", () => {
    expect(deviceDecision({ ...base, boundFactorId: "a", windowOpen: true, verifiedFactorIds: ["a", "b"], aal2Fresh: true }).kind).toBe("need_approval");
  });
});
