import { describe, expect, it } from "vitest";
import { isMultipart, parseRange, partCount, partObjects, partSlices, splitStored, validPartSizes, withParts } from "./parts";

describe("video nhiều phần", () => {
  it("đường dẫn lưu ↔ các object thật", () => {
    expect(withParts("w/v.mp4", 1)).toBe("w/v.mp4");
    expect(withParts("w/v.mp4", 3)).toBe("w/v.mp4#p3");
    expect(splitStored("w/v.mp4#p3")).toEqual({ path: "w/v.mp4", parts: 3 });
    expect(splitStored("w/v.mp4")).toEqual({ path: "w/v.mp4", parts: 1 });
    expect(partObjects("w/v.mp4#p3")).toEqual(["w/v.mp4.part000", "w/v.mp4.part001", "w/v.mp4.part002"]);
    expect(partObjects("w/v.mp4")).toEqual(["w/v.mp4"]);
    expect(isMultipart("w/v.mp4#p2")).toBe(true);
    expect(isMultipart("w/v.mp4")).toBe(false);
  });
  it("số phần", () => {
    expect(partCount(10, 4)).toBe(3);
    expect(partCount(8, 4)).toBe(2);
    expect(partCount(0, 4)).toBe(1);
  });
  it("cắt khoảng byte qua ranh giới các phần", () => {
    // size 10, phần 4: [0..4) [4..8) [8..10)
    expect(partSlices(10, 2, 9, 4)).toEqual([
      { index: 0, from: 2, to: 4 },
      { index: 1, from: 0, to: 4 },
      { index: 2, from: 0, to: 1 },
    ]);
    expect(partSlices(10, 4, 8, 4)).toEqual([{ index: 1, from: 0, to: 4 }]);
    expect(partSlices(10, 8, 99, 4)).toEqual([{ index: 2, from: 0, to: 2 }]);
    expect(partSlices(10, 5, 5, 4)).toEqual([]);
    // ghép lại đủ byte
    const total = partSlices(10, 0, 10, 4).reduce((n, s) => n + s.to - s.from, 0);
    expect(total).toBe(10);
  });
  it("kiểm kích thước các phần", () => {
    expect(validPartSizes([4, 4, 2], 4)).toBe(true);
    expect(validPartSizes([4, 3, 2], 4)).toBe(false);
    expect(validPartSizes([4, null], 4)).toBe(false);
    expect(validPartSizes([4, 0], 4)).toBe(false);
    expect(validPartSizes([], 4)).toBe(false);
  });
  it("đọc header Range", () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange("bytes=0-", 100)).toEqual([0, 100]);
    expect(parseRange("bytes=10-19", 100)).toEqual([10, 20]);
    expect(parseRange("bytes=90-200", 100)).toEqual([90, 100]);
    expect(parseRange("bytes=-10", 100)).toEqual([90, 100]);
    expect(parseRange("bytes=100-", 100)).toBe("invalid");
    expect(parseRange("bytes=0-1,5-6", 100)).toBe("invalid");
  });
});
