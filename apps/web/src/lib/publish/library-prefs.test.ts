import { describe, expect, it } from "vitest";
import { DEFAULT_LIBRARY_PREFS, parseLibraryPrefs, pickTop } from "./library-prefs";

describe("parseLibraryPrefs", () => {
  it("mặc định khi rỗng hoặc sai kiểu", () => {
    expect(parseLibraryPrefs(null)).toEqual(DEFAULT_LIBRARY_PREFS);
    expect(parseLibraryPrefs({ layout: "xyz", topIds: "a" })).toEqual(DEFAULT_LIBRARY_PREFS);
  });
  it("giữ giá trị hợp lệ, giữ vị trí ô, bỏ trùng và cắt còn 3 ô", () => {
    expect(parseLibraryPrefs({ layout: "masonry", showTop: false, topIds: ["a", "a", "b", "c", 5], hoverPlay: false })).toEqual({ layout: "masonry", showTop: false, topIds: ["a", "", "b"], hoverPlay: false });
    expect(parseLibraryPrefs({ topIds: ["", "b"] }).topIds).toEqual(["", "b"]);
    expect(parseLibraryPrefs({ topIds: ["", ""] }).topIds).toEqual([]);
  });
});

describe("pickTop", () => {
  const all = ["a", "b", "c", "d"].map((id) => ({ id }));
  it("ô tự chọn lấp chỗ trống, không trùng video đã chọn", () => {
    expect(pickTop(["c"], all, all.slice(0, 3)).map((x) => [x.v.id, x.chosen])).toEqual([["c", true], ["a", false], ["b", false]]);
  });
  it("video đã xoá thì bị bỏ qua", () => {
    expect(pickTop(["zzz", "b"], all, all).map((x) => x.v.id)).toEqual(["a", "b", "c"]);
  });
});
