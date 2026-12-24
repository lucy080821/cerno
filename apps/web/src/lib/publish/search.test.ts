import { describe, expect, it } from "vitest";
import { findInMedia, MAX_HITS } from "./search";

const segs = [
  { s: 0, e: 2, t: "Chào cả gia đình mình." },
  { s: 2, e: 5, t: "Hôm nay nói về giá" },
  { s: 5, e: 8, t: "ship đi Đà Nẵng nhé!" },
];

describe("findInMedia", () => {
  it("tìm cụm vắt qua hai câu và trả giây của câu bắt đầu", () => {
    expect(findInMedia("giá ship", segs, null)).toEqual([{ at: 2, text: "Hôm nay nói về giá" }]);
  });
  it("gõ không dấu thì bỏ dấu, gõ có dấu thì so có dấu", () => {
    expect(findInMedia("da nang", segs, null)[0]?.at).toBe(5);
    expect(findInMedia("gia", segs, null).map((h) => h.at)).toEqual([0, 2]);
    expect(findInMedia("giá", segs, null).map((h) => h.at)).toEqual([2]);
  });
  it("gõ dở từ cuối vẫn ra, nhưng không khớp giữa một từ", () => {
    expect(findInMedia("giá sh", segs, null)).toHaveLength(1);
    expect(findInMedia("hip", segs, null)).toEqual([]);
  });
  it("khớp mô tả hình: đưa đúng câu, không có giây", () => {
    expect(findInMedia("ao trang", [], "Một người đứng trong bếp. Cô mặc áo trắng.")).toEqual([{ at: null, text: "Cô mặc áo trắng." }]);
  });
  it("bỏ qua từ khoá quá ngắn hoặc toàn ký hiệu, giới hạn số chỗ khớp", () => {
    expect(findInMedia("a", segs, null)).toEqual([]);
    expect(findInMedia("!!!", segs, "x")).toEqual([]);
    expect(findInMedia("xin", Array.from({ length: 20 }, (_, i) => ({ s: i, e: i + 1, t: "xin" })), null)).toHaveLength(MAX_HITS);
  });
});
