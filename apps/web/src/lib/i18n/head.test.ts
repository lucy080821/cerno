import { describe, expect, it } from "vitest";
import { site } from "@/lib/site";
import { descriptionFor, titleFor } from "./head";

describe("tiêu đề tab theo ngôn ngữ", () => {
  it("đổi giữa hai bản mặc định", () => {
    expect(titleFor("en", site.titles.vi)).toBe(site.titles.en);
    expect(titleFor("vi", site.titles.en)).toBe(site.titles.vi);
  });
  it("không đụng tới tiêu đề đã đúng ngôn ngữ hoặc tiêu đề riêng của trang", () => {
    expect(titleFor("vi", site.titles.vi)).toBeNull();
    expect(titleFor("en", "Doanh thu quý 4 | Cerno")).toBeNull();
  });
  it("mô tả cũng đổi theo ngôn ngữ", () => {
    expect(descriptionFor("en", site.descriptions.vi)).toBe(site.descriptions.en);
    expect(descriptionFor("vi", "mô tả riêng")).toBeNull();
  });
  it("tiêu đề mới bắt đầu bằng tên thương hiệu và đủ ngắn để không bị cắt ở tab và kết quả tìm kiếm", () => {
    for (const t of Object.values(site.titles)) {
      expect(t.startsWith(`${site.name} | `)).toBe(true);
      expect(t.length).toBeLessThanOrEqual(65);
    }
  });
});
