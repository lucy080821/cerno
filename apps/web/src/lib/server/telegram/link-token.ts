import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Mã nối Telegram: đi trong link `t.me/<bot>?start=<mã>` (Telegram chỉ cho [A-Za-z0-9_-], tối đa 64 ký tự).
 * Mã gắn với MỘT người dùng, ký HMAC (khoá derive từ TOKEN_ENCRYPTION_KEY) và hết hạn sau 15 phút, nên ai mở link bằng
 * tài khoản Telegram nào thì Telegram đó chỉ được nối vào đúng tài khoản Cerno đã tạo mã.
 */
export const LINK_TTL_MS = 15 * 60 * 1000;

const SIG_BYTES = 12;

export function linkSecret(env: Record<string, string | undefined> = process.env): Buffer {
  const k = Buffer.from(env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY phải là 32 byte, mã hoá base64");
  return createHmac("sha256", k).update("cerno-telegram-link-v1").digest();
}

const uuidToBytes = (id: string) => Buffer.from(id.replace(/-/g, ""), "hex");
const bytesToUuid = (b: Buffer) => {
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createLinkToken(userId: string, secret: Buffer, now = Date.now()): string {
  if (!UUID.test(userId)) throw new Error("userId không hợp lệ");
  const exp = Buffer.alloc(4);
  exp.writeUInt32BE(Math.floor((now + LINK_TTL_MS) / 1000));
  const body = Buffer.concat([uuidToBytes(userId), exp]);
  const sig = createHmac("sha256", secret).update(body).digest().subarray(0, SIG_BYTES);
  return Buffer.concat([body, sig]).toString("base64url");
}

/** Trả user id nếu mã đúng chữ ký và chưa hết hạn, ngược lại null. */
export function verifyLinkToken(token: string | null | undefined, secret: Buffer, now = Date.now()): string | null {
  if (!token || token.length > 64 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  let raw: Buffer;
  try {
    raw = Buffer.from(token, "base64url");
  } catch {
    return null;
  }
  if (raw.length !== 16 + 4 + SIG_BYTES) return null;
  const body = raw.subarray(0, 20);
  const want = createHmac("sha256", secret).update(body).digest().subarray(0, SIG_BYTES);
  if (!timingSafeEqual(raw.subarray(20), want)) return null;
  if (body.readUInt32BE(16) * 1000 < now) return null;
  return bytesToUuid(body.subarray(0, 16));
}
