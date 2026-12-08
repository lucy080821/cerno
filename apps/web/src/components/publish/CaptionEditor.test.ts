import { describe, expect, it } from "vitest";
import { splitHashtags } from "./CaptionEditor";

describe("splitHashtags", () => {
  it("tách hashtag có dấu, giữ nguyên xuống dòng", () => {
    expect(splitHashtags("Áo đẹp #review #thờitrang\n\nXem #a1")).toEqual([
      { text: "Áo đẹp ", tag: false },
      { text: "#review", tag: true },
      { text: " ", tag: false },
      { text: "#thờitrang", tag: true },
      { text: "\n\nXem ", tag: false },
      { text: "#a1", tag: true },
    ]);
  });
  it("không coi # dính chữ hoặc đứng một mình là hashtag", () => {
    expect(splitHashtags("abc#x # ##y")).toEqual([{ text: "abc#x # ##y", tag: false }]);
  });
});
