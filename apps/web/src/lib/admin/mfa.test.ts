import { describe, expect, it } from "vitest";
import { totpFresh } from "./mfa";

const now = 1_800_000_000_000;
const t = (agoSec: number) => ({ method: "totp", timestamp: now / 1000 - agoSec });
describe("totpFresh", () => {
  it("trong 8 giờ thì hợp lệ", () => expect(totpFresh([t(60)], now)).toBe(true));
  it("quá 8 giờ thì phải nhập lại", () => expect(totpFresh([t(8 * 3600 + 5)], now)).toBe(false));
  it("lấy lần mới nhất", () => expect(totpFresh([t(9 * 3600), t(100)], now)).toBe(true));
  it("không có totp, rỗng hoặc null thì không hợp lệ", () => {
    expect(totpFresh([{ method: "otp", timestamp: now / 1000 }], now)).toBe(false);
    expect(totpFresh([], now)).toBe(false);
    expect(totpFresh(null, now)).toBe(false);
  });
});
