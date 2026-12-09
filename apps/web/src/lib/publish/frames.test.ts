import { describe, expect, it } from "vitest";
import { MAX_FRAMES, frameSize, frameTimes, isJpeg } from "./frames";

describe("khung hình cho AI xem", () => {
  it("mốc lấy khung nằm giữa mỗi đoạn chia đều, không chạm đầu/cuối video", () => {
    expect(frameTimes(60, 6)).toEqual([5, 15, 25, 35, 45, 55]);
    const t = frameTimes(2, 4);
    expect(t[0]).toBeGreaterThan(0);
    expect(t[t.length - 1]).toBeLessThan(2);
  });
  it("thời lượng hỏng thì không có mốc; số khung bị kẹp", () => {
    expect(frameTimes(0)).toEqual([]);
    expect(frameTimes(NaN)).toEqual([]);
    expect(frameTimes(100, 99)).toHaveLength(MAX_FRAMES);
    expect(frameTimes(100, 0)).toHaveLength(1);
  });
  it("thu nhỏ giữ tỉ lệ, không phóng to, kích thước chẵn", () => {
    expect(frameSize(1920, 1080, 640)).toEqual({ w: 640, h: 360 });
    expect(frameSize(1080, 1920, 640)).toEqual({ w: 360, h: 640 });
    expect(frameSize(320, 240, 640)).toEqual({ w: 320, h: 240 });
    expect(frameSize(0, 10)).toEqual({ w: 0, h: 0 });
  });
  it("chỉ nhận đúng chữ ký JPEG", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe(false);
    expect(isJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
  });
});
