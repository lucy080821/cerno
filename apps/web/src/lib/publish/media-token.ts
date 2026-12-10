import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Mã cho link proxy ảnh `/api/publish/media/<mã>`: TikTok chỉ kéo ảnh (PULL_FROM_URL) từ tên miền đã xác minh, nên ảnh trong kho riêng
 * tư được đưa ra qua tên miền Cerno bằng link có chữ ký HMAC (khoá derive từ TOKEN_ENCRYPTION_KEY) và hết hạn sau `MEDIA_TTL_MS`.
 * Mã chỉ mở được đúng MỘT file ảnh JPEG (hoặc một video nhiều phần) trong bucket social-videos. Hàm thuần (trừ `mediaSecret` đọc khoá).
 */
export const MEDIA_TTL_MS = 3 * 3600_000;
/** Đường dẫn ảnh trong bucket: `<workspace>/<id>.jpg` (ảnh gốc của thư viện ảnh) hoặc `<workspace>/<id>-<8 hex>.jpg` (ảnh đã sửa). */
export const MEDIA_PATH_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}(-[0-9a-f]{8})?\.jpg$/;
/**
 * Video lưu nhiều phần (`lib/publish/parts.ts`): `<workspace>/<id>.<mp4|mov|webm>#p<N>`. Link proxy ghép các phần lại (có hỗ trợ Range)
 * để trình duyệt phát video và Facebook kéo file qua `file_url`. Mã của video mang theo tổng dung lượng `s`.
 */
export const MEDIA_VIDEO_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|mov|webm)#p\d{1,3}$/;
const allowed = (p: string) => MEDIA_PATH_RE.test(p) || MEDIA_VIDEO_RE.test(p);

export function mediaSecret(env: Record<string, string | undefined> = process.env): Buffer {
  const k = Buffer.from(env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY phải là 32 byte, mã hoá base64");
  return createHmac("sha256", k).update("cerno-publish-media-v1").digest();
}

const sign = (body: string, secret: Buffer) => createHmac("sha256", secret).update(body).digest().subarray(0, 18).toString("base64url");

export function createMediaToken(path: string, secret: Buffer, now = Date.now(), size?: number): string {
  if (!allowed(path)) throw new Error("Đường dẫn ảnh không hợp lệ");
  const video = MEDIA_VIDEO_RE.test(path);
  if (video && !(Number.isSafeInteger(size) && (size as number) > 0)) throw new Error("Thiếu dung lượng video");
  const payload = video ? { p: path, x: Math.floor((now + MEDIA_TTL_MS) / 1000), s: size } : { p: path, x: Math.floor((now + MEDIA_TTL_MS) / 1000) };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** Đường dẫn ảnh nếu mã đúng chữ ký và chưa hết hạn, ngược lại null. */
export function verifyMediaToken(token: string | null | undefined, secret: Buffer, now = Date.now()): string | null {
  return verifyMedia(token, secret, now)?.path ?? null;
}

/** Như `verifyMediaToken`, kèm dung lượng (chỉ có với video nhiều phần). */
export function verifyMedia(token: string | null | undefined, secret: Buffer, now = Date.now()): { path: string; size: number | null } | null {
  if (!token || token.length > 400 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const [body, sig] = token.split(".") as [string, string];
  const want = Buffer.from(sign(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const j = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { p?: unknown; x?: unknown; s?: unknown };
    if (typeof j.p !== "string" || typeof j.x !== "number" || !allowed(j.p) || j.x * 1000 < now) return null;
    if (MEDIA_VIDEO_RE.test(j.p)) {
      if (typeof j.s !== "number" || !Number.isSafeInteger(j.s) || j.s <= 0) return null;
      return { path: j.p, size: j.s };
    }
    return { path: j.p, size: null };
  } catch {
    return null;
  }
}

/** Link proxy đầy đủ trên địa chỉ công khai của site (phải là https). */
export function mediaUrl(siteUrl: string | undefined, path: string, secret: Buffer, now = Date.now(), size?: number): string | null {
  let origin: string;
  try {
    const u = new URL(siteUrl ?? "");
    if (u.protocol !== "https:") return null;
    origin = u.origin;
  } catch {
    return null;
  }
  return `${origin}/api/publish/media/${createMediaToken(path, secret, now, size)}`;
}
