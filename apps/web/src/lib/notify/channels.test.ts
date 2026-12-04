import { describe, expect, it } from "vitest";
import { normalizeChannels, toggleChannel } from "./channels";

describe("chọn kênh gửi", () => {
  it("giữ đúng lựa chọn: chỉ email, chỉ Telegram, cả hai", () => {
    expect(normalizeChannels(["email"])).toEqual(["email"]);
    expect(normalizeChannels(["telegram"])).toEqual(["telegram"]);
    expect(normalizeChannels(["telegram", "email"])).toEqual(["email", "telegram"]);
  });
  it("rỗng, thiếu hoặc giá trị lạ thì mặc định email", () => {
    expect(normalizeChannels([])).toEqual(["email"]);
    expect(normalizeChannels(null)).toEqual(["email"]);
    expect(normalizeChannels(["zalo", "sms"])).toEqual(["email"]);
  });
  it("bật/tắt từng kênh nhưng luôn còn ít nhất một", () => {
    expect(toggleChannel(["email"], "telegram", true)).toEqual(["email", "telegram"]);
    expect(toggleChannel(["email", "telegram"], "email", false)).toEqual(["telegram"]);
    expect(toggleChannel(["telegram"], "telegram", false)).toEqual(["telegram"]);
    expect(toggleChannel(["email"], "email", false)).toEqual(["email"]);
  });
});
