/**
 * Pixabay (kho video miễn phí) cho B-roll trong trình sửa video nhanh. Phần thuần: đọc phản hồi API thành danh sách gọn
 * và kiểm link tải (chỉ cdn.pixabay.com) để proxy phía máy chủ không bị dùng tải file tuỳ ý. Có test.
 * API: https://pixabay.com/api/docs/#api_videos — khoá chỉ nằm ở máy chủ (`PIXABAY_API_KEY`).
 */

export interface BrollHit {
  id: number;
  /** Trang của video trên Pixabay (ghi nguồn). */
  pageUrl: string;
  tags: string;
  /** Giây. */
  duration: number;
  user: string;
  /** Ảnh xem trước (cdn.pixabay.com). */
  thumb: string;
  /** Bản nhẹ để xem trước khi rê chuột (tiny, ~720p). */
  preview: string;
  /** Bản dùng để ghép: tiny hoặc small (≤ 1920px, nhẹ để xử lý trong trình duyệt). */
  file: string;
  width: number;
  height: number;
  size: number;
}

export interface BrollPage {
  total: number;
  hits: BrollHit[];
}

type Rendition = { url?: unknown; width?: unknown; height?: unknown; size?: unknown; thumbnail?: unknown };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Chỉ nhận link https của cdn.pixabay.com (thumbnail, video). */
export function isPixabayCdn(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "cdn.pixabay.com" && !u.username && !u.password && !u.port;
  } catch {
    return false;
  }
}

function rendition(r: unknown): { url: string; width: number; height: number; size: number; thumb: string } | null {
  if (!r || typeof r !== "object") return null;
  const x = r as Rendition;
  const url = str(x.url);
  if (!url || !isPixabayCdn(url)) return null;
  const thumb = str(x.thumbnail);
  return { url, width: num(x.width), height: num(x.height), size: num(x.size), thumb: isPixabayCdn(thumb) ? thumb : "" };
}

/** Phản hồi thô của Pixabay → danh sách đã lọc (bỏ video thiếu file hợp lệ). */
export function parsePixabay(json: unknown): BrollPage {
  if (!json || typeof json !== "object") return { total: 0, hits: [] };
  const j = json as { totalHits?: unknown; hits?: unknown };
  const hits: BrollHit[] = [];
  for (const h of Array.isArray(j.hits) ? j.hits : []) {
    if (!h || typeof h !== "object") continue;
    const o = h as Record<string, unknown>;
    const v = (o.videos ?? {}) as Record<string, unknown>;
    const tiny = rendition(v.tiny);
    const small = rendition(v.small);
    // Ghép bằng bản nhẹ nhất mà vẫn đủ nét: tiny (~720p) nếu có, không thì small.
    const use = tiny ?? small;
    if (!use) continue;
    const id = num(o.id);
    if (!id) continue;
    hits.push({
      id,
      pageUrl: str(o.pageURL).startsWith("https://pixabay.com/") ? str(o.pageURL) : `https://pixabay.com/videos/id-${id}/`,
      tags: str(o.tags).slice(0, 200),
      duration: num(o.duration),
      user: str(o.user).slice(0, 80),
      thumb: use.thumb || small?.thumb || "",
      preview: use.url,
      file: use.url,
      width: use.width,
      height: use.height,
      size: use.size,
    });
  }
  return { total: num(j.totalHits), hits };
}

/** Phản hồi của API ảnh → cùng dạng `BrollHit` (duration = 0; `file` = bản ≤ 1280px, đủ nét cho khung 1080p). */
export function parsePixabayImages(json: unknown): BrollPage {
  if (!json || typeof json !== "object") return { total: 0, hits: [] };
  const j = json as { totalHits?: unknown; hits?: unknown };
  const hits: BrollHit[] = [];
  for (const h of Array.isArray(j.hits) ? j.hits : []) {
    if (!h || typeof h !== "object") continue;
    const o = h as Record<string, unknown>;
    const id = num(o.id);
    const file = str(o.largeImageURL) || str(o.webformatURL);
    if (!id || !isPixabayCdn(file)) continue;
    const prev = str(o.webformatURL) || str(o.previewURL);
    hits.push({
      id,
      pageUrl: str(o.pageURL).startsWith("https://pixabay.com/") ? str(o.pageURL) : `https://pixabay.com/photos/id-${id}/`,
      tags: str(o.tags).slice(0, 200),
      duration: 0,
      user: str(o.user).slice(0, 80),
      thumb: isPixabayCdn(prev) ? prev : "",
      preview: file,
      file,
      width: num(o.imageWidth),
      height: num(o.imageHeight),
      size: num(o.imageSize),
    });
  }
  return { total: num(j.totalHits), hits };
}

export type PixabayKind = "video" | "image";
export type BrollOrientation = "all" | "horizontal" | "vertical";

/** Link gọi API (không gồm khoá trong log). `q` tối đa 100 ký tự như Pixabay yêu cầu. */
export function pixabayUrl(key: string, q: string, page: number, lang: "vi" | "en", kind: PixabayKind = "video"): string {
  const u = new URL(kind === "image" ? "https://pixabay.com/api/" : "https://pixabay.com/api/videos/");
  if (kind === "image") u.searchParams.set("image_type", "photo");
  u.searchParams.set("key", key);
  u.searchParams.set("q", q.trim().slice(0, 100));
  u.searchParams.set("page", String(Math.max(1, Math.min(20, Math.floor(page) || 1))));
  u.searchParams.set("per_page", "24");
  u.searchParams.set("safesearch", "true");
  u.searchParams.set("lang", lang);
  return u.toString();
}

/** Lọc theo hướng ở phía Cerno (API video của Pixabay không có tham số hướng). */
export function byOrientation(hits: BrollHit[], o: BrollOrientation): BrollHit[] {
  if (o === "all") return hits;
  return hits.filter((h) => (o === "vertical" ? h.height > h.width : h.width >= h.height));
}
