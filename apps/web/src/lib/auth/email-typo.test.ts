import { describe, expect, it } from "vitest";
import { suggestEmail } from "./email-typo";

describe("suggestEmail", () => {
  it("sửa tên miền gõ nhầm", () => {
    expect(suggestEmail("maya@gmial.com")).toBe("maya@gmail.com");
    expect(suggestEmail("Maya@Gmal.com ")).toBe("maya@gmail.com");
    expect(suggestEmail("an@hotmial.com")).toBe("an@hotmail.com");
    expect(suggestEmail("an@yahoo.con")).toBe("an@yahoo.com");
  });
  it("không gợi ý khi đã đúng hoặc là tên miền riêng", () => {
    expect(suggestEmail("maya@gmail.com")).toBeNull();
    expect(suggestEmail("maya@congty.vn")).toBeNull();
    expect(suggestEmail("maya@")).toBeNull();
    expect(suggestEmail("maya")).toBeNull();
  });
});
