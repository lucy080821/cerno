import { applyAdjust, cropPixels, fitImage, rotatedSize, type ImageEdit, type TextLayer } from "./image-edit";

/**
 * Vẽ ảnh đã sửa ra canvas (chỉ chạy ở trình duyệt). Thứ tự: xoay + lật → cắt → thu nhỏ → chỉnh màu (từng điểm ảnh) → chữ.
 * Dùng chung cho xem trước (cạnh nhỏ) và lúc lưu (vừa khung 1080p), nên ảnh lưu giống hệt bản xem trước.
 */
export interface RenderOpts {
  /** Bỏ qua vùng cắt (chế độ cắt: hiện cả ảnh để kéo khung). */
  ignoreCrop?: boolean;
  /** Bỏ qua chữ. */
  noText?: boolean;
  /** Cạnh dài tối đa của canvas xem trước; không đặt = vừa khung 1080p (lưu). */
  maxSide?: number;
}

export const FONT_STACK = '"Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, sans-serif';

export function renderEdit(img: CanvasImageSource & { width: number; height: number }, srcW: number, srcH: number, edit: ImageEdit, opts: RenderOpts = {}): HTMLCanvasElement {
  const rs = rotatedSize(srcW, srcH, edit.rotate);
  const crop = opts.ignoreCrop ? { x: 0, y: 0, w: rs.w, h: rs.h } : cropPixels(edit.crop, rs.w, rs.h);
  const out = opts.maxSide ? fitImage(crop.w, crop.h, opts.maxSide, opts.maxSide) : fitImage(crop.w, crop.h);
  const c = document.createElement("canvas");
  c.width = out.w;
  c.height = out.h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  ctx.imageSmoothingQuality = "high";
  const k = out.w / crop.w;
  ctx.save();
  ctx.scale(k, k);
  ctx.translate(-crop.x, -crop.y);
  ctx.translate(rs.w / 2, rs.h / 2);
  ctx.rotate((edit.rotate * Math.PI) / 180);
  ctx.scale(edit.flipH ? -1 : 1, edit.flipV ? -1 : 1);
  ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
  ctx.restore();
  const data = ctx.getImageData(0, 0, out.w, out.h);
  applyAdjust(data.data, edit.adjust, edit.filter);
  ctx.putImageData(data, 0, 0);
  if (!opts.noText) for (const t of edit.texts) drawText(ctx, t, out.w, out.h);
  return c;
}

/** Hộp bao (điểm ảnh) của một lớp chữ trên ảnh rộng `w` (dùng để bắt chuột khi kéo chữ). */
export function textBox(ctx: CanvasRenderingContext2D, t: TextLayer, w: number, h: number) {
  const px = Math.max(8, t.size * w);
  ctx.font = `${t.bold ? 700 : 500} ${px}px ${FONT_STACK}`;
  const lines = t.text.split("\n");
  const lh = px * 1.25;
  const tw = Math.max(...lines.map((l) => ctx.measureText(l).width), px * 0.5);
  const th = lh * lines.length;
  const pad = t.bg ? px * 0.35 : 0;
  return { px, lines, lh, tw, th, pad, x: t.x * w - tw / 2 - pad, y: t.y * h - th / 2 - pad, bw: tw + pad * 2, bh: th + pad * 2 };
}

function drawText(ctx: CanvasRenderingContext2D, t: TextLayer, w: number, h: number) {
  if (!t.text.trim()) return;
  const b = textBox(ctx, t, w, h);
  if (t.bg) {
    ctx.fillStyle = isLight(t.color) ? "rgba(20, 22, 43, 0.62)" : "rgba(255, 255, 255, 0.78)";
    const r = b.px * 0.3;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.bw, b.bh, r);
    ctx.fill();
  } else {
    ctx.shadowColor = isLight(t.color) ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.6)";
    ctx.shadowBlur = b.px * 0.18;
  }
  ctx.fillStyle = t.color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  b.lines.forEach((line, i) => ctx.fillText(line, t.x * w, t.y * h - b.th / 2 + b.lh * (i + 0.5)));
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
}

function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return true;
  const n = parseInt(m[1]!, 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}

/** Canvas → JPEG, giảm chất lượng dần cho tới khi vừa `maxBytes`. */
export async function canvasJpeg(c: HTMLCanvasElement, maxBytes: number): Promise<Blob> {
  for (const q of [0.92, 0.85, 0.78, 0.7, 0.6]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (b && b.size <= maxBytes) return b;
  }
  throw new Error("too_large");
}

/** Ảnh thu nhỏ (cạnh dài 480px) cho lưới thư viện. */
export async function thumbOf(c: HTMLCanvasElement): Promise<Blob | null> {
  const k = Math.min(1, 480 / Math.max(c.width, c.height));
  const t = document.createElement("canvas");
  t.width = Math.max(1, Math.round(c.width * k));
  t.height = Math.max(1, Math.round(c.height * k));
  t.getContext("2d")?.drawImage(c, 0, 0, t.width, t.height);
  return new Promise((r) => t.toBlob(r, "image/jpeg", 0.8));
}

/** Đọc ảnh (File hoặc Blob tải về) thành ảnh vẽ được lên canvas, đã áp hướng EXIF (createImageBitmap). */
export async function loadBitmap(src: Blob): Promise<{ img: CanvasImageSource & { width: number; height: number }; w: number; h: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(src, { imageOrientation: "from-image" });
      return { img: bmp, w: bmp.width, h: bmp.height };
    } catch {
      /* thử bằng thẻ img bên dưới */
    }
  }
  const url = URL.createObjectURL(src);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("decode"));
      img.src = url;
    });
    return { img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}
