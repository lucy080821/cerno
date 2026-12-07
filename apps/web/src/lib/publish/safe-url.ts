import { isIP } from "node:net";

/**
 * Chống SSRF cho `base_url` do người dùng nhập (AI tự host, kiểu OpenAI): chỉ https, không cổng lạ của dịch vụ nội bộ, phân giải DNS
 * rồi CHẶN mọi IP nội bộ/loopback/link-local/metadata. Gọi ngay trước MỖI lần gửi yêu cầu (tên miền có thể đổi IP).
 * Hạn chế còn lại: DNS rebinding giữa lúc kiểm và lúc kết nối (cửa sổ rất ngắn); fetch đặt `redirect: "manual"` nên không bị chuyển hướng vào trong.
 */
export type Lookup = (host: string) => Promise<string[]>;

export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase().replace(/^\[|\]$/g, "");
    if (s === "::" || s === "::1") return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (mapped) return isPrivateIp(mapped[1]!);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s) || s.startsWith("64:ff9b:") || s.startsWith("2001:db8");
  }
  return true;
}

export class UnsafeUrlError extends Error {}

/** Chuẩn hoá base URL (bỏ "/" cuối, bỏ "/chat/completions" nếu người dùng dán cả). Không hợp lệ thì ném. */
export function normalizeBaseUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new UnsafeUrlError("Địa chỉ không hợp lệ.");
  }
  if (u.protocol !== "https:") throw new UnsafeUrlError("Chỉ nhận địa chỉ https://.");
  if (u.username || u.password) throw new UnsafeUrlError("Không ghi tên đăng nhập/mật khẩu trong địa chỉ.");
  u.hash = "";
  u.search = "";
  return u.toString().replace(/\/chat\/completions\/?$/, "").replace(/\/+$/, "");
}

export async function assertPublicUrl(raw: string, lookup: Lookup): Promise<URL> {
  const u = new URL(normalizeBaseUrl(raw));
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal"))
    throw new UnsafeUrlError("Không được dùng địa chỉ nội bộ.");
  const ips = isIP(host) ? [host] : await lookup(host).catch(() => [] as string[]);
  if (ips.length === 0) throw new UnsafeUrlError("Không tìm thấy máy chủ của địa chỉ này.");
  if (ips.some(isPrivateIp)) throw new UnsafeUrlError("Không được dùng địa chỉ nội bộ.");
  return u;
}
