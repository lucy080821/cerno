import { describe, expect, it } from "vitest";
import { DEFAULT_LIBRARY_PREFS, parseLibraryPrefs, pickTop } from "./library-prefs";

describe("parseLibraryPrefs", () => {
  it("mặc định khi rỗng hoặc sai kiểu", () => {
    expect(parseLibraryPrefs(null)).toEqual(DEFAULT_LIBRARY_PREFS);
    expect(parseLibraryPrefs({ layout: "xyz", topIds: "a" })).toEqual(DEFAULT_LIBRARY_PREFS);
  });
  it("giữ giá trị hợp lệ, giữ vị trí ô, bỏ trùng và cắt còn 2 ô", () => {
    expect(parseLibraryPrefs({ layout: "masonry", showTop: false, topIds: ["a", "a", "b", "c", 5] })).toEqual({ layout: "masonry", showTop: false, topIds: ["a", ""] });
    expect(parseLibraryPrefs({ topIds: ["", "b"] }).topIds).toEqual(["", "b"]);
    expect(parseLibraryPrefs({ topIds: ["", ""] }).topIds).toEqual([]);
  });
});

describe("pickTop", () => {
  const all = ["a", "b", "c", "d"].map((id) => ({ id }));
  it("count 3: ô thứ ba lấy video tự chọn", () => {
    expect(pickTop(["c"], all, all, 3).map((x) => x.v.id)).toEqual(["c", "a", "b"]);
  });
  it("ô tự chọn lấp chỗ trống, không trùng video đã chọn", () => {
    expect(pickTop(["c"], all, all.slice(0, 2)).map((x) => [x.v.id, x.chosen])).toEqual([["c", true], ["a", false]]);
  });
  it("video đã xoá thì bị bỏ qua", () => {
    expect(pickTop(["zzz", "b"], all, all).map((x) => x.v.id)).toEqual(["a", "b"]);
  });
});
