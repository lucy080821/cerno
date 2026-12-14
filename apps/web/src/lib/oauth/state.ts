import { appHref, configuredRootDomain, type VerticalId } from "../verticals/registry";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Tham số `state` của luồng OAuth: ký HMAC để không ai giả mạo được, gắn với NGƯỜI DÙNG (callback phải đúng người đã bắt đầu)
 * và hết hạn sau 10 phút. Hàm thuần nhận khoá (derive từ TOKEN_ENCRYPTION_KEY ở `stateSecret`) nên test được.
 */
export interface OAuthState {
  /** provider id */
  p: string;
  /** user id người bắt đầu */
  u: string;
  /** trang quay về (đường dẫn trong app) */
  r: string;
  /** hết hạn (ms) */
  x: number;
  /** nonce */
  n: string;
  /** kênh (social_channels.id) mà tài khoản vừa kết nối sẽ thuộc về (chỉ nền tảng đăng bài) */
  c?: string;
}

export const STATE_TTL_MS = 10 * 60 * 1000;

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function stateSecret(env: Record<string, string | undefined>): Buffer {
  const k = Buffer.from(env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY phải là 32 byte, mã hoá base64");
  return createHmac("sha256", k).update("cerno-oauth-state-v1").digest();
}

export function signState(args: { provider: string; userId: string; returnTo: string; channelId?: string; now?: number }, secret: Buffer): string {
  const payload: OAuthState = { p: args.provider, u: args.userId, r: args.returnTo, x: (args.now ?? Date.now()) + STATE_TTL_MS, n: randomBytes(9).toString("base64url"), ...(args.channelId ? { c: args.channelId } : {}) };
  const body = b64(JSON.stringify(payload));
  return `${body}.${b64(createHmac("sha256", secret).update(body).digest())}`;
}

export function verifyState(token: string | null | undefined, secret: Buffer, now = Date.now()): OAuthState | null {
  if (!token || token.length > 1000) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const want = createHmac("sha256", secret).update(body).digest();
  let given: Buffer;
  try {
    given = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<OAuthState>;
    if (typeof s.p !== "string" || typeof s.u !== "string" || typeof s.r !== "string" || typeof s.x !== "number" || typeof s.n !== "string") return null;
    if (s.x < now) return null;
    if (s.c !== undefined && typeof s.c !== "string") return null;
    return s as OAuthState;
  } catch {
    return null;
  }
}

/** Trang được phép quay về sau khi kết nối (tránh open redirect). */
const RETURN_ALLOWED = ["/sources", "/dashboards", "/apps", "/publish"];
export const safeReturn = (v: string | null | undefined): string => (v && RETURN_ALLOWED.includes(v) ? v : "/sources");

/** Trang chỉ có ở một subdomain (vd `/publish` chỉ ở social.): quay về đúng subdomain đó, không thì host gốc trả 404. */
const RETURN_VERTICAL: Record<string, VerticalId> = { "/publish": "social" };

/** Địa chỉ đầy đủ để quay về sau OAuth (callback luôn chạy ở tên miền chính). */
export function returnUrl(origin: string, path: string, configuredRoot: string | null = configuredRootDomain()): string {
  const v = RETURN_VERTICAL[path.split("?")[0]!];
  if (v) {
    try {
      const u = new URL(origin);
      const href = appHref(v, path, { hostname: u.hostname, port: u.port, protocol: u.protocol }, configuredRoot);
      if (href) return href;
    } catch {
      /* origin lạ: rơi về host gốc */
    }
  }
  return `${origin}${path}`;
}
