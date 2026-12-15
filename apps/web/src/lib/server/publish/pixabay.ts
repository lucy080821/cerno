import "server-only";
import { byOrientation, parsePixabay, parsePixabayImages, pixabayUrl, type BrollOrientation, type BrollPage, type PixabayKind } from "@/lib/publish/pixabay";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";

/** Pixabay yêu cầu lưu kết quả tìm kiếm 24 giờ để giảm số lần gọi API. */
const CACHE_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 500;
const cache = new Map<string, { at: number; page: BrollPage }>();

export class PixabayError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function pixabayKey(): Promise<string | null> {
  await ensureRuntimeConfig();
  const k = process.env.PIXABAY_API_KEY?.trim();
  return k ? k : null;
}

export async function searchBroll(q: string, page: number, lang: "vi" | "en", orientation: BrollOrientation, fetchImpl: typeof fetch = fetch, kind: PixabayKind = "video"): Promise<BrollPage> {
  const key = await pixabayKey();
  if (!key) throw new PixabayError("Tìm B-roll chưa được bật trên máy chủ.", 503);
  const ck = `${kind}|${lang}|${page}|${q.trim().toLowerCase()}`;
  const hit = cache.get(ck);
  let result: BrollPage;
  if (hit && Date.now() - hit.at < CACHE_MS) result = hit.page;
  else {
    let res: Response;
    try {
      res = await fetchImpl(pixabayUrl(key, q, page, lang, kind), { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    } catch {
      throw new PixabayError("Không kết nối được Pixabay, thử lại sau.", 502);
    }
    if (res.status === 429) throw new PixabayError("Pixabay đang giới hạn số lần tìm, thử lại sau ít phút.", 429);
    if (!res.ok) throw new PixabayError("Pixabay không trả kết quả, thử lại sau.", 502);
    const json = await res.json().catch(() => null);
    result = kind === "image" ? parsePixabayImages(json) : parsePixabay(json);
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
    cache.set(ck, { at: Date.now(), page: result });
  }
  return { total: result.total, hits: byOrientation(result.hits, orientation) };
}
