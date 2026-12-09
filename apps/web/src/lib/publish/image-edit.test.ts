import { describe, expect, it } from "vitest";
import {
  applyAdjust,
  centeredCrop,
  clampCrop,
  cropPixels,
  dragCrop,
  effectiveAdjust,
  emptyEdit,
  fitImage,
  isUntouched,
  moveText,
  newText,
  nextRotation,
  rotatedSize,
  NO_ADJUST,
} from "./image-edit";

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

describe("sửa ảnh: hình học", () => {
  it("xoay vòng 90° và đổi kích thước", () => {
    expect(nextRotation(0, 1)).toBe(90);
    expect(nextRotation(0, -1)).toBe(270);
    expect(nextRotation(270, 1)).toBe(0);
    expect(rotatedSize(400, 300, 90)).toEqual({ w: 300, h: 400 });
    expect(rotatedSize(400, 300, 180)).toEqual({ w: 400, h: 300 });
  });
  it("khung cắt giữa đúng tỉ lệ theo điểm ảnh", () => {
    const c = centeredCrop(1600, 900, 1);
    expect(close((c.w * 1600) / (c.h * 900), 1)).toBe(true);
    expect(c).toMatchObject({ y: 0, h: 1 });
    expect(close(c.x + c.w / 2, 0.5)).toBe(true);
    const v = centeredCrop(1000, 1000, 9 / 16);
    expect(close((v.w * 1000) / (v.h * 1000), 9 / 16)).toBe(true);
  });
  it("kéo góc giữ tỉ lệ và không tràn ảnh", () => {
    const start = centeredCrop(1600, 900, 1);
    const r = dragCrop(start, "se", 0.5, 0.5, 1, 1600 / 900);
    expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
    expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9);
    expect(close((r.w * 1600) / (r.h * 900), 1, 1e-6)).toBe(true);
    // Góc đối diện đứng yên.
    expect(close(r.x, start.x)).toBe(true);
    expect(close(r.y, start.y)).toBe(true);
  });
  it("kéo góc trên trái: góc dưới phải đứng yên; tự do thì đổi tự do", () => {
    const start = { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };
    const r = dragCrop(start, "nw", 0.1, -0.1, null, 1);
    expect(close(r.x + r.w, 0.8)).toBe(true);
    expect(close(r.y + r.h, 0.8)).toBe(true);
    expect(close(r.w, 0.5)).toBe(true);
    expect(close(r.h, 0.7)).toBe(true);
  });
  it("dời khung không ra ngoài ảnh, khung tối thiểu", () => {
    expect(dragCrop({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, "move", 1, 1, null, 1)).toEqual({ x: 0.6, y: 0.6, w: 0.4, h: 0.4 });
    const tiny = dragCrop({ x: 0.2, y: 0.2, w: 0.3, h: 0.3 }, "se", -1, -1, null, 1);
    expect(tiny.w).toBeGreaterThanOrEqual(0.05);
    expect(clampCrop({ x: -1, y: 2, w: 3, h: 0 })).toEqual({ x: 0, y: 0.95, w: 1, h: 0.05 });
  });
  it("vùng cắt ra điểm ảnh", () => {
    expect(cropPixels(null, 400, 300)).toEqual({ x: 0, y: 0, w: 400, h: 300 });
    expect(cropPixels({ x: 0.25, y: 0, w: 0.5, h: 1 }, 400, 300)).toEqual({ x: 100, y: 0, w: 200, h: 300 });
  });
  it("vừa khung 1080p: cạnh dài ≤ 1920, cạnh ngắn ≤ 1080, ảnh nhỏ giữ nguyên", () => {
    expect(fitImage(4000, 3000)).toEqual({ w: 1440, h: 1080 });
    expect(fitImage(3000, 6000)).toEqual({ w: 960, h: 1920 });
    expect(fitImage(800, 600)).toEqual({ w: 800, h: 600 });
    expect(fitImage(0, 10)).toEqual({ w: 0, h: 0 });
  });
});

describe("sửa ảnh: màu và chữ", () => {
  it("không chỉnh gì thì điểm ảnh giữ nguyên", () => {
    const d = new Uint8ClampedArray([10, 120, 250, 255]);
    applyAdjust(d, { ...NO_ADJUST }, "none");
    expect([...d]).toEqual([10, 120, 250, 255]);
    expect(isUntouched(emptyEdit())).toBe(true);
    expect(isUntouched({ ...emptyEdit(), filter: "mono" })).toBe(false);
  });
  it("tăng sáng làm sáng hơn, đen trắng ra xám, ấm thì đỏ hơn xanh; alpha giữ nguyên", () => {
    const bright = new Uint8ClampedArray([100, 100, 100, 128]);
    applyAdjust(bright, { ...NO_ADJUST, brightness: 50 });
    expect(bright[0]).toBeGreaterThan(100);
    expect(bright[3]).toBe(128);
    const mono = new Uint8ClampedArray([200, 50, 30, 255]);
    applyAdjust(mono, { ...NO_ADJUST }, "mono");
    expect(Math.abs(mono[0]! - mono[1]!)).toBeLessThanOrEqual(1);
    expect(Math.abs(mono[1]! - mono[2]!)).toBeLessThanOrEqual(1);
    const warm = new Uint8ClampedArray([128, 128, 128, 255]);
    applyAdjust(warm, { ...NO_ADJUST, warmth: 80 });
    expect(warm[0]!).toBeGreaterThan(warm[2]!);
  });
  it("bộ lọc cộng thêm vào chỉnh màu, kẹp trong -100..100", () => {
    expect(effectiveAdjust({ ...NO_ADJUST, saturation: 90 }, "vivid").saturation).toBe(100);
    expect(effectiveAdjust({ ...NO_ADJUST }, "vintage").sepia).toBeGreaterThan(0);
  });
  it("chữ: tạo mới ở giữa, kéo không ra ngoài ảnh", () => {
    const t = newText();
    expect(t).toMatchObject({ x: 0.5, y: 0.5 });
    expect(newText().id).not.toBe(t.id);
    expect(moveText(t, 1.5, -0.2)).toMatchObject({ x: 1, y: 0 });
  });
});
