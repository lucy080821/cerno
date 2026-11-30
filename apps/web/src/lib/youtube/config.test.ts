import { describe, expect, it } from "vitest";
import { youtubeKeyStatus } from "./config";

describe("youtubeKeyStatus", () => {
  it("có khóa thì sẵn sàng, kể cả khi có dấu cách thừa quanh khóa", () => {
    expect(youtubeKeyStatus({ YOUTUBE_API_KEY: "AIzaXYZ" })).toEqual({ ready: true, problem: null, similar: [] });
    expect(youtubeKeyStatus({ YOUTUBE_API_KEY: "  AIzaXYZ \n" }).ready).toBe(true);
  });
  it("không có biến nào", () => {
    expect(youtubeKeyStatus({ OTHER: "x" })).toEqual({ ready: false, problem: "missing", similar: [] });
  });
  it("biến có nhưng trống hoặc chỉ toàn dấu cách", () => {
    expect(youtubeKeyStatus({ YOUTUBE_API_KEY: "" }).problem).toBe("empty");
    expect(youtubeKeyStatus({ YOUTUBE_API_KEY: "   " }).problem).toBe("empty");
  });
  it("gợi ý tên biến gần giống khi gõ nhầm (dư dấu cách, sai chữ hoa, thiếu API)", () => {
    expect(youtubeKeyStatus({ "YOUTUBE_API_KEY ": "AIza", Youtube_Key: "AIza" })).toEqual({ ready: false, problem: "typo", similar: ["YOUTUBE_API_KEY ", "Youtube_Key"] });
  });
  it("không bao giờ trả giá trị của biến", () => {
    const r = youtubeKeyStatus({ YOUTUBE_KEY: "AIzaSECRET" });
    expect(JSON.stringify(r)).not.toContain("SECRET");
  });
  it("giới hạn số tên và ký tự lạ", () => {
    const env = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`YOUTUBE_${i}<script>`, "x"]));
    const r = youtubeKeyStatus(env);
    expect(r.similar).toHaveLength(5);
    expect(r.similar.join("")).not.toContain("<");
  });
});
