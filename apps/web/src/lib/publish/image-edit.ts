/**
 * Lõi THUẦN của trình sửa ảnh cơ bản ở trang Đăng bài (không phụ thuộc trình duyệt, có test): cắt theo tỉ lệ, xoay 90°, lật, chỉnh màu
 * (sáng, tương phản, bão hoà, ấm/lạnh), bộ lọc có sẵn, chữ chèn lên ảnh. Vẽ thật ra canvas ở `image-render.ts` (chỉ trình duyệt).
 * Chỉnh màu làm trên từng điểm ảnh (không dùng `ctx.filter` vì Safari chưa hỗ trợ), nên xem trước và ảnh lưu giống hệt nhau.
 */

export type Rotation = 0 | 90 | 180 | 270;

/** Vùng cắt, tính theo PHẦN của ảnh SAU KHI XOAY (0..1). */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Adjust {
  /** -100..100 */
  brightness: number;
  contrast: number;
  saturation: number;
  /** Âm = lạnh (xanh), dương = ấm (vàng cam). */
  warmth: number;
}

export const FILTERS = ["none", "vivid", "warm", "cool", "mono", "vintage", "fade", "dramatic"] as const;
export type FilterId = (typeof FILTERS)[number];
export const FILTER_LABEL: Record<FilterId, string> = {
  none: "Gốc",
  vivid: "Rực rỡ",
  warm: "Ấm",
  cool: "Lạnh",
  mono: "Đen trắng",
  vintage: "Cổ điển",
  fade: "Phai màu",
  dramatic: "Kịch tính",
};

export interface TextLayer {
  id: string;
  text: string;
  /** Tâm chữ, theo phần của ảnh ĐẦU RA (0..1). */
  x: number;
  y: number;
  /** Cỡ chữ = phần của bề ngang ảnh đầu ra (0.02..0.2). */
  size: number;
  color: string;
  bold: boolean;
  /** Nền mờ sau chữ để dễ đọc trên ảnh rối. */
  bg: boolean;
}

export interface ImageEdit {
  rotate: Rotation;
  flipH: boolean;
  flipV: boolean;
  crop: CropRect | null;
  adjust: Adjust;
  filter: FilterId;
  texts: TextLayer[];
}

export const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0 };
export const emptyEdit = (): ImageEdit => ({ rotate: 0, flipH: false, flipV: false, crop: null, adjust: { ...NO_ADJUST }, filter: "none", texts: [] });

export const isUntouched = (e: ImageEdit): boolean =>
  e.rotate === 0 && !e.flipH && !e.flipV && !e.crop && e.filter === "none" && e.texts.length === 0 && Object.values(e.adjust).every((v) => v === 0);

/** Tỉ lệ cắt có sẵn (rộng/cao). null = tự do. "Gốc" do giao diện tính từ ảnh. */
export const ASPECTS: [string, number | null][] = [
  ["Tự do", null],
  ["1:1", 1],
  ["4:5", 4 / 5],
  ["9:16", 9 / 16],
  ["16:9", 16 / 9],
  ["1,91:1", 1.91],
];

/** Kích thước ảnh sau khi xoay. */
export function rotatedSize(w: number, h: number, rot: Rotation): { w: number; h: number } {
  return rot === 90 || rot === 270 ? { w: h, h: w } : { w, h };
}

export const nextRotation = (r: Rotation, dir: 1 | -1): Rotation => (((r + dir * 90 + 360) % 360) as Rotation);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Vùng cắt lớn nhất, đặt giữa, đúng tỉ lệ `aspect` (rộng/cao, theo điểm ảnh) trên ảnh rộng `w`, cao `h`. */
export function centeredCrop(w: number, h: number, aspect: number): CropRect {
  const img = w / h;
  if (aspect >= img) {
    const ch = img / aspect;
    return { x: 0, y: (1 - ch) / 2, w: 1, h: ch };
  }
  const cw = aspect / img;
  return { x: (1 - cw) / 2, y: 0, w: cw, h: 1 };
}

/** Kẹp vùng cắt vào trong ảnh, giữ kích thước tối thiểu. */
export function clampCrop(r: CropRect, min = 0.05): CropRect {
  const w = clamp(r.w, min, 1);
  const h = clamp(r.h, min, 1);
  return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
}

export type Handle = "move" | "nw" | "ne" | "sw" | "se";

/**
 * Kéo vùng cắt: `move` dời cả khung, góc thì đổi kích thước với góc đối diện đứng yên. `dx`, `dy` theo phần của ảnh. `aspect` (rộng/cao
 * theo điểm ảnh) giữ tỉ lệ khi đổi kích thước; `imgAspect` = rộng/cao của ảnh (đổi tỉ lệ điểm ảnh sang tỉ lệ phần).
 */
export function dragCrop(r: CropRect, handle: Handle, dx: number, dy: number, aspect: number | null, imgAspect: number, min = 0.05): CropRect {
  if (handle === "move") return { ...r, x: clamp(r.x + dx, 0, 1 - r.w), y: clamp(r.y + dy, 0, 1 - r.h) };
  const left = handle === "nw" || handle === "sw";
  const top = handle === "nw" || handle === "ne";
  // Góc đứng yên.
  const ax = left ? r.x + r.w : r.x;
  const ay = top ? r.y + r.h : r.y;
  let w = clamp(r.w + (left ? -dx : dx), min, left ? ax : 1 - ax);
  let h = clamp(r.h + (top ? -dy : dy), min, top ? ay : 1 - ay);
  if (aspect) {
    // Tỉ lệ theo phần: (w * imgW) / (h * imgH) = aspect → h = w * imgAspect / aspect.
    const k = imgAspect / aspect;
    const maxW = left ? ax : 1 - ax;
    const maxH = top ? ay : 1 - ay;
    // Theo chiều kéo nhiều hơn, rồi thu lại nếu tràn ảnh.
    if (Math.abs(dx) >= Math.abs(dy * k)) h = w * k;
    else w = h / k;
    if (h > maxH) {
      h = maxH;
      w = h / k;
    }
    if (w > maxW) {
      w = maxW;
      h = w * k;
    }
    if (w < min || h < min) {
      const s = Math.max(min / w, min / h);
      w *= s;
      h *= s;
    }
  }
  return { x: left ? ax - w : ax, y: top ? ay - h : ay, w, h };
}

/** Vùng cắt theo điểm ảnh (làm tròn) trên ảnh đã xoay rộng `w`, cao `h`. */
export function cropPixels(crop: CropRect | null, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const c = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.round(c.x * w);
  const y = Math.round(c.y * h);
  return { x, y, w: Math.max(1, Math.min(w - x, Math.round(c.w * w))), h: Math.max(1, Math.min(h - y, Math.round(c.h * h))) };
}

/**
 * Ảnh lưu trong thư viện vừa khung 1080p: cạnh dài ≤ 1920 và cạnh ngắn ≤ 1080 (TikTok chỉ nhận ảnh tới 1080p; Facebook, LinkedIn
 * hiển thị tốt ở cỡ này). Ảnh nhỏ hơn giữ nguyên.
 */
export const IMAGE_MAX_LONG = 1920;
export const IMAGE_MAX_SHORT = 1080;
export function fitImage(w: number, h: number, maxLong = IMAGE_MAX_LONG, maxShort = IMAGE_MAX_SHORT): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const k = Math.min(1, maxLong / Math.max(w, h), maxShort / Math.min(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Chỉnh màu của bộ lọc (cộng thêm vào chỉnh màu của người dùng) + hiệu ứng riêng. */
const FILTER_ADJUST: Record<FilterId, Partial<Adjust> & { sepia?: number; fade?: number }> = {
  none: {},
  vivid: { saturation: 35, contrast: 12 },
  warm: { warmth: 35, saturation: 8 },
  cool: { warmth: -35 },
  mono: { saturation: -100, contrast: 10 },
  vintage: { sepia: 0.55, contrast: -8, fade: 0.12 },
  fade: { fade: 0.22, saturation: -18 },
  dramatic: { contrast: 38, saturation: -15, brightness: -6 },
};

/** Chỉnh màu cuối cùng = người dùng + bộ lọc (kẹp -100..100). */
export function effectiveAdjust(a: Adjust, f: FilterId): Adjust & { sepia: number; fade: number } {
  const p = FILTER_ADJUST[f];
  const c = (v: number) => clamp(v, -100, 100);
  return {
    brightness: c(a.brightness + (p.brightness ?? 0)),
    contrast: c(a.contrast + (p.contrast ?? 0)),
    saturation: c(a.saturation + (p.saturation ?? 0)),
    warmth: c(a.warmth + (p.warmth ?? 0)),
    sepia: p.sepia ?? 0,
    fade: p.fade ?? 0,
  };
}

/** Bảng tra 256 giá trị cho sáng + tương phản + phai màu (áp như nhau cho cả 3 kênh). */
export function toneLut(brightness: number, contrast: number, fade: number): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  const c = contrast * 1.28;
  const f = (259 * (c + 255)) / (255 * (259 - c));
  for (let i = 0; i < 256; i++) {
    let v = i + brightness * 0.8;
    v = f * (v - 128) + 128;
    v = v * (1 - fade) + 255 * fade * 0.55;
    lut[i] = v;
  }
  return lut;
}

/** Chỉnh màu TẠI CHỖ trên dữ liệu RGBA (ImageData.data). Kênh alpha giữ nguyên. */
export function applyAdjust(data: Uint8ClampedArray, adjust: Adjust, filter: FilterId = "none"): void {
  const a = effectiveAdjust(adjust, filter);
  if (!a.brightness && !a.contrast && !a.saturation && !a.warmth && !a.sepia && !a.fade) return;
  const lut = toneLut(a.brightness, a.contrast, a.fade);
  const sat = 1 + a.saturation / 100;
  const warm = a.warmth * 0.35;
  const sep = a.sepia;
  for (let i = 0; i < data.length; i += 4) {
    let r = lut[data[i]!]!;
    let g = lut[data[i + 1]!]!;
    let b = lut[data[i + 2]!]!;
    if (sat !== 1) {
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = gray + (r - gray) * sat;
      g = gray + (g - gray) * sat;
      b = gray + (b - gray) * sat;
    }
    if (warm) {
      r += warm;
      g += warm * 0.25;
      b -= warm;
    }
    if (sep) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b;
      const sg = 0.349 * r + 0.686 * g + 0.168 * b;
      const sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r = r * (1 - sep) + sr * sep;
      g = g * (1 - sep) + sg * sep;
      b = b * (1 - sep) + sb * sep;
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

export const TEXT_COLORS = ["#ffffff", "#14162b", "#ffd60a", "#ff4d6d", "#19c3b1", "#6d5efc"];
let seq = 0;
export function newText(text = "Nhập chữ"): TextLayer {
  seq += 1;
  return { id: `t${Date.now().toString(36)}${seq}`, text, x: 0.5, y: 0.5, size: 0.08, color: "#ffffff", bold: true, bg: true };
}

/** Kẹp vị trí chữ trong ảnh. */
export const moveText = (t: TextLayer, x: number, y: number): TextLayer => ({ ...t, x: clamp(x, 0, 1), y: clamp(y, 0, 1) });
