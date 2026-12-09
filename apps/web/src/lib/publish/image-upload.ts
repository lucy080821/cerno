import { MAX_IMAGE_BYTES } from "@/lib/limits";
import { ApiError, api, type AiPrefs, type AnalyzeResult } from "@/components/publish/api";
import { emptyEdit, type ImageEdit } from "./image-edit";
import { FRAME_MAX_SIDE, MAX_FRAME_BYTES } from "./frames";
import { canvasJpeg, loadBitmap, renderEdit, thumbOf } from "./image-render";

/** Loại file ảnh nhận ở thư viện ảnh (trình duyệt đọc được); mọi ảnh được đổi sang JPEG trước khi tải lên. */
export const IMAGE_ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/heic", "image/heif"];
/** File gốc tối đa (trước khi nén). */
export const IMAGE_SOURCE_MAX = 40 * 1024 * 1024;

export interface PreparedImage {
  jpeg: Blob;
  thumb: Blob | null;
  width: number;
  height: number;
}

/** Vẽ ảnh (kèm chỉnh sửa nếu có) ra JPEG vừa khung 1080p + ảnh thu nhỏ. */
export async function prepareImage(src: Blob, edit: ImageEdit = emptyEdit()): Promise<PreparedImage> {
  let bmp;
  try {
    bmp = await loadBitmap(src);
  } catch {
    throw new ApiError("Không đọc được ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP.", 0);
  }
  const canvas = renderEdit(bmp.img, bmp.w, bmp.h, edit);
  let jpeg: Blob;
  try {
    jpeg = await canvasJpeg(canvas, MAX_IMAGE_BYTES);
  } catch {
    throw new ApiError("Ảnh quá lớn, hãy chọn ảnh khác.", 0);
  }
  return { jpeg, thumb: await thumbOf(canvas), width: canvas.width, height: canvas.height };
}

/** Tải ảnh đã lưu về (link có chữ ký) để sửa hoặc cho AI xem. */
export async function fetchSavedImage(id: string): Promise<Blob> {
  const { url } = await api.videoUrl(id);
  if (!url) throw new ApiError("Không mở được ảnh.", 0);
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new ApiError("Không tải được ảnh.", 0);
  }
  if (!res.ok) throw new ApiError("Không tải được ảnh.", res.status);
  return res.blob();
}

/** AI xem ảnh: thu nhỏ ảnh thành một "khung hình" (≤ 640px, JPEG) rồi gửi cùng đường với AI xem video. */
export async function analyzeImage(id: string, language: AiPrefs["language"]): Promise<AnalyzeResult> {
  const bmp = await loadBitmap(await fetchSavedImage(id));
  const canvas = renderEdit(bmp.img, bmp.w, bmp.h, emptyEdit(), { maxSide: FRAME_MAX_SIDE });
  let frame: Blob;
  try {
    frame = await canvasJpeg(canvas, MAX_FRAME_BYTES);
  } catch {
    throw new ApiError("Không thu nhỏ được ảnh để AI xem.", 0);
  }
  return api.analyzeVideo(id, null, language, [frame]);
}
