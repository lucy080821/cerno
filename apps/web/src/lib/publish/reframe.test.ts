import { describe, expect, it } from "vitest";
import { FRAMES, frameSize, sameAspect, subtitleChars } from "./reframe";

const f = (id: string) => FRAMES.find((x) => x.id === id)!;

describe("reframe", () => {
  it("kích thước số chẵn, cạnh ngắn 720 hoặc 1080", () => {
    expect(frameSize(f("16:9"), "fast")).toEqual({ w: 1280, h: 720 });
    expect(frameSize(f("9:16"), "keep")).toEqual({ w: 1080, h: 1920 });
    expect(frameSize(f("4:5"), "fast")).toEqual({ w: 720, h: 900 });
    expect(frameSize(f("1:1"), "fast")).toEqual({ w: 720, h: 720 });
  });
  it("nhận ra video gốc đã đúng tỉ lệ", () => {
    expect(sameAspect(1920, 1080, f("16:9"))).toBe(true);
    expect(sameAspect(1920, 1080, f("9:16"))).toBe(false);
    expect(sameAspect(1080, 1350, f("4:5"))).toBe(true);
    expect(sameAspect(0, 0, f("1:1"))).toBe(false);
  });
  it("dòng phụ đề ngắn hơn ở khung dọc", () => {
    expect(subtitleChars(f("9:16"))).toBeLessThan(subtitleChars(f("16:9")));
  });
});
