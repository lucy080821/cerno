import { cleanHost, rootOf } from "@/lib/verticals/registry";

/** Host của trang quản trị: `admin.<tên miền gốc>` (dev: `admin.localhost`). Hàm thuần, dùng được trong middleware. */
export function isAdminHost(host: string | null | undefined, configuredRoot: string | null): boolean {
  const h = cleanHost(host);
  const root = rootOf(h, configuredRoot);
  return !!root && h === `admin.${root}`;
}
