import { graphBase } from "@/lib/oauth/facebook";
import { igBase } from "@/lib/oauth/instagram";

/**
 * Ảnh đại diện thật của tài khoản đã kết nối (Page, kênh YouTube, TikTok, Instagram, LinkedIn).
 * Không lưu vào DB: hỏi nền tảng bằng token của kết nối, tải ảnh qua máy chủ (trình duyệt không gọi thẳng CDN của nền tảng,
 * link ảnh của Facebook/Instagram có chữ ký và hết hạn) rồi nhớ trong bộ nhớ 6 giờ.
 */
type Env = Record<string, string | undefined>;
const TIMEOUT = 10_000;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_TTL_MS = 6 * 60 * 60 * 1000;

/** Chỉ tải ảnh từ CDN của các nền tảng (chặn SSRF nếu nền tảng trả về link lạ). */
const HOSTS = [/\.fbcdn\.net$/, /\.facebook\.com$/, /\.cdninstagram\.com$/, /\.googleusercontent\.com$/, /\.ggpht\.com$/, /\.ytimg\.com$/, /\.tiktokcdn(-[a-z]+)?\.com$/, /\.tiktokcdn\.com$/, /\.licdn\.com$/, /\.fbsbx\.com$/];
export function allowedImageUrl(u: unknown): string | null {
  if (typeof u !== "string" || !u) return null;
  try {
    const url = new URL(u);
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return null;
    const host = `.${url.hostname.toLowerCase()}`;
    return HOSTS.some((h) => h.test(host)) ? url.toString() : null;
  } catch {
    return null;
  }
}

async function getJson(url: string, f: typeof fetch, headers?: Record<string, string>): Promise<Record<string, unknown> | null> {
  try {
    const r = await f(url, { headers, signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}
const pick = (o: unknown, ...path: string[]): unknown => path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);

/** Link ảnh đại diện hiện tại của tài khoản, null nếu nền tảng không trả hoặc link không thuộc CDN được phép. */
export async function avatarUrlFor(provider: string, accountId: string, token: string, env: Env = process.env, f: typeof fetch = fetch): Promise<string | null> {
  const t = encodeURIComponent(token);
  let raw: unknown = null;
  switch (provider) {
    case "facebook_pages": {
      const j = await getJson(`${graphBase(env)}/${encodeURIComponent(accountId)}/picture?type=large&redirect=false&access_token=${t}`, f);
      raw = pick(j, "data", "url");
      break;
    }
    case "google_youtube_publish": {
      const j = await getJson("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", f, { authorization: `Bearer ${token}` });
      const items = (pick(j, "items") as unknown[] | undefined) ?? [];
      const item = items.find((i) => pick(i, "id") === accountId) ?? items[0];
      raw = pick(item, "snippet", "thumbnails", "medium", "url") ?? pick(item, "snippet", "thumbnails", "default", "url");
      break;
    }
    case "tiktok": {
      const j = await getJson("https://open.tiktokapis.com/v2/user/info/?fields=avatar_url", f, { authorization: `Bearer ${token}` });
      raw = pick(j, "data", "user", "avatar_url");
      break;
    }
    case "instagram": {
      const j = await getJson(`${igBase(env)}/${encodeURIComponent(accountId)}?fields=profile_picture_url&access_token=${t}`, f);
      raw = pick(j, "profile_picture_url");
      break;
    }
    case "linkedin": {
      const j = await getJson("https://api.linkedin.com/v2/userinfo", f, { authorization: `Bearer ${token}` });
      raw = pick(j, "picture");
      break;
    }
  }
  return allowedImageUrl(raw);
}

export type AvatarImage = { bytes: Uint8Array; type: string };

/** Tải ảnh (không theo chuyển hướng, chỉ image/*, ≤ 2 MB). */
export async function fetchAvatarImage(url: string, f: typeof fetch = fetch): Promise<AvatarImage | null> {
  try {
    const r = await f(url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
    if (!r.ok) return null;
    const type = (r.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
    const len = Number(r.headers.get("content-length") ?? 0);
    if (len > AVATAR_MAX_BYTES) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length || buf.length > AVATAR_MAX_BYTES) return null;
    return { bytes: buf, type };
  } catch {
    return null;
  }
}

/** Bộ nhớ ảnh theo id kết nối (kể cả "không có ảnh" để không hỏi lại liên tục). */
const cache = new Map<string, { img: AvatarImage | null; at: number }>();
const MAX_ENTRIES = 300;
export function cachedAvatar(id: string, now = Date.now()): AvatarImage | null | undefined {
  const c = cache.get(id);
  if (!c) return undefined;
  if (now - c.at > (c.img ? AVATAR_TTL_MS : 30 * 60_000)) {
    cache.delete(id);
    return undefined;
  }
  return c.img;
}
export function rememberAvatar(id: string, img: AvatarImage | null, now = Date.now()) {
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(id, { img, at: now });
}
export const forgetAvatar = (id: string) => cache.delete(id);
