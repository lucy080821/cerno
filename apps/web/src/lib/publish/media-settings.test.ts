import { describe, expect, it } from "vitest";
import { brandFor, captionLang, parseMediaSettings, timeKind } from "./media-settings";

const CH = "11111111-1111-4111-8111-111111111111";

describe("cài đặt workspace", () => {
  it("dữ liệu trống hoặc lạ rơi về mặc định: email bật, caption theo lời thoại", () => {
    for (const raw of [null, {}, { times: 5, mail: "x", brand: [], channels: { bad: {} } }]) {
      const s = parseMediaSettings(raw);
      expect(s.times).toEqual({ long: [], short: [], image: [] });
      expect(s.mail).toEqual({ failed: true, stuck: true, revoked: true, expiring: true, storage: true, published: false, notice: false, daily: false, gap: false, weekly: false, hour: 8, weekday: 1, gapDays: 3 });
      expect(s.brand.lang).toBe("video");
      expect(s.channels).toEqual({});
    }
  });
  it("email: giữ lựa chọn hợp lệ, giờ/ngày lạ về mặc định", () => {
    expect(parseMediaSettings({ mail: { failed: false, weekly: true, daily: "có", hour: 20, weekday: 0, gapDays: 7 } }).mail).toMatchObject({ failed: false, weekly: true, daily: false, hour: 20, weekday: 0, gapDays: 7 });
    expect(parseMediaSettings({ mail: { hour: 3, weekday: 9, gapDays: 4 } }).mail).toMatchObject({ hour: 8, weekday: 1, gapDays: 3 });
  });
  it("giờ: bỏ giờ sai và trùng, xếp tăng dần, tối đa 4", () => {
    expect(parseMediaSettings({ times: { long: ["21:00", "7:30", "24:00", "21:00", "07:30", "12:00", "19:30", "20:00"] } }).times.long).toEqual(["07:30", "12:00", "19:30", "20:00"]);
  });
  it("hashtag bỏ dấu #, khoảng trắng và trùng", () => {
    expect(parseMediaSettings({ brand: { hashtags: ["#Cerno", "Cerno", " du lịch ", "#"] } }).brand.hashtags).toEqual(["Cerno", "dulịch"]);
  });
  it("kênh chỉ ghi đè ô đã điền; kênh lạ dùng hồ sơ chung", () => {
    const s = parseMediaSettings({ brand: { about: "chung", tone: "vui", lang: "vi", hashtags: ["a"] }, channels: { [CH]: { tone: "nghiêm túc", lang: "en" } } });
    expect(brandFor(s, CH)).toMatchObject({ about: "chung", tone: "nghiêm túc", lang: "en", hashtags: ["a"] });
    expect(brandFor(s, null)).toBe(s.brand);
    expect(brandFor(s, "khac")).toBe(s.brand);
  });
  it("ngôn ngữ caption và loại nội dung", () => {
    const b = parseMediaSettings({}).brand;
    expect(captionLang(b, "en", "vi")).toBe("en");
    expect(captionLang(b, "vi", "en")).toBe("vi");
    expect(captionLang(b, null, "en")).toBe("en");
    expect(captionLang({ ...b, lang: "vi" }, "en", "en")).toBe("vi");
    const v = { durationSec: 40, width: 1080, height: 1920 };
    expect([timeKind("video", v), timeKind("video", { ...v, durationSec: 600 }), timeKind("image", v)]).toEqual(["short", "long", "image"]);
  });
});
