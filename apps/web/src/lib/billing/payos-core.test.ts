import { describe, expect, it } from "vitest";
import { sign, signingString, verifySignature } from "./payos-core";

const KEY = "test-checksum-key";

describe("PayOS: ký và kiểm chữ ký", () => {
  it("sắp khoá tăng dần, null thành rỗng", () => {
    expect(signingString({ b: 2, a: "x", c: null, d: undefined })).toBe("a=x&b=2&c=&d=");
  });

  it("chữ ký không phụ thuộc thứ tự khoá khi tạo object", () => {
    expect(sign({ orderCode: 123, amount: 199000 }, KEY)).toBe(sign({ amount: 199000, orderCode: 123 }, KEY));
  });

  it("chấp nhận chữ ký đúng, từ chối khi đổi số tiền hoặc sai khoá", () => {
    const data = { orderCode: 123456789, amount: 199000, description: "Cerno", reference: "FT1" };
    const sig = sign(data, KEY);
    expect(verifySignature(data, sig, KEY)).toBe(true);
    expect(verifySignature({ ...data, amount: 1000 }, sig, KEY)).toBe(false);
    expect(verifySignature(data, sig, "khac")).toBe(false);
    expect(verifySignature(data, "", KEY)).toBe(false);
  });
});
