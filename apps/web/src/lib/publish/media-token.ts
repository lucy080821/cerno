import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Mã cho link proxy ảnh `/api/publish/media/<mã>`: TikTok chỉ kéo ảnh (PULL_FROM_URL) từ tên miền đã xác minh, nên ảnh trong kho riêng
 * tư được đưa ra qua tên miền Cerno bằng link có chữ ký HMAC (khoá derive từ TOKEN_ENCRYPTION_KEY) và hết hạn sau `MEDIA_TTL_MS`.
 * Mã chỉ mở được đúng MỘT file ảnh JPEG trong bucket social-videos. Hàm thuần (trừ `mediaSecret` đọc khoá).
 */
export const MEDIA_TTL_MS = 3 * 3600_000;
/** Đường dẫn ảnh trong bucket: `<workspace>/<id>.jpg` (ảnh gốc của thư viện ảnh) hoặc `<workspace>/<id>-<8 hex>.jpg` (ảnh đã sửa). */
export const MEDIA_PATH_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}(-[0-9a-f]{8})?\.jpg$/;

export function mediaSecret(env: Record<string, string | undefined> = process.env): Buffer {
  const k = Buffer.from(env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY phải là 32 byte, mã hoá base64");
  return createHmac("sha256", k).update("cerno-publish-media-v1").digest();
}

const sign = (body: string, secret: Buffer) => createHmac("sha256", secret).update(body).digest().subarray(0, 18).toString("base64url");

export function createMediaToken(path: string, secret: Buffer, now = Date.now()): string {
  if (!MEDIA_PATH_RE.test(path)) throw new Error("Đường dẫn ảnh không hợp lệ");
  const body = Buffer.from(JSON.stringify({ p: path, x: Math.floor((now + MEDIA_TTL_MS) / 1000) })).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** Đường dẫn ảnh nếu mã đúng chữ ký và chưa hết hạn, ngược lại null. */
export function verifyMediaToken(token: string | null | undefined, secret: Buffer, now = Date.now()): string | null {
  if (!token || token.length > 400 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const [body, sig] = token.split(".") as [string, string];
  const want = Buffer.from(sign(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const j = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { p?: unknown; x?: unknown };
    if (typeof j.p !== "string" || typeof j.x !== "number" || !MEDIA_PATH_RE.test(j.p) || j.x * 1000 < now) return null;
    return j.p;
  } catch {
    return null;
  }
}

/** Link proxy đầy đủ trên địa chỉ công khai của site (phải là https). */
export function mediaUrl(siteUrl: string | undefined, path: string, secret: Buffer, now = Date.now()): string | null {
  let origin: string;
  try {
    const u = new URL(siteUrl ?? "");
    if (u.protocol !== "https:") return null;
    origin = u.origin;
  } catch {
    return null;
  }
  return `${origin}/api/publish/media/${createMediaToken(path, secret, now)}`;
}
