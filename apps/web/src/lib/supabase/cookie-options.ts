import { configuredRootDomain, sharedCookieDomain } from "@/lib/verticals/registry";

/**
 * Tuỳ chọn cookie phiên Supabase để MỘT lần đăng nhập dùng được ở mọi subdomain (ecom., ad., social., digital.cerno.cloud).
 * Chỉ đặt `domain` khi host thuộc tên miền gốc đã cấu hình; localhost và host lạ giữ cookie riêng từng host như cũ.
 */
export function sharedCookieOptions(host: string | null | undefined): { domain: string } | undefined {
  const domain = sharedCookieDomain(host, configuredRootDomain());
  return domain ? { domain } : undefined;
}

/**
 * Chuỗi Set-Cookie xoá bản cookie CŨ chỉ gắn với một host (không có Domain). Phải xoá, vì người dùng đã đăng nhập trước khi
 * có cookie dùng chung sẽ có hai cookie cùng tên; trình duyệt gửi bản cũ trước nên phiên cũ che mất phiên mới.
 */
export function hostOnlyExpiry(names: Iterable<string>): string[] {
  return [...new Set(names)].map((n) => `${n}=; Path=/; Max-Age=0; SameSite=Lax`);
}
