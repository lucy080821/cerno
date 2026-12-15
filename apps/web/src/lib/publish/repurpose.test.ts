import { describe, expect, it } from "vitest";
import { parseSuggestions, subtitleTexts } from "./repurpose";

describe("repurpose", () => {
  it("ép đoạn trong video, cắt đoạn quá dài, bỏ đoạn ngắn và đoạn chồng nhau", () => {
    const r = parseSuggestions({ clips: [
      { start: 100, end: 400, title: "A" }, { start: 5, end: 8, title: "ngắn" }, { start: 150, end: 200, title: "chồng" }, { start: 0, end: 30, title: "B" }, { start: 500, end: 900, title: "C" },
    ] }, 600);
    expect(r.map((c) => [c.start, c.end])).toEqual([[0, 30], [100, 190], [500, 590]]);
  });
  it("đầu ra hỏng thì trả rỗng", () => {
    expect(parseSuggestions(null, 100)).toEqual([]);
    expect(parseSuggestions({ clips: "x" }, 100)).toEqual([]);
  });
  it("phụ đề dời về 0", () => {
    const t = subtitleTexts([{ s: 9, e: 12, t: "xin chào" }, { s: 20, e: 22, t: "ngoài" }], 10, 20);
    expect(t).toHaveLength(1);
    expect(t[0]!.at).toBe(0);
  });
});
