import "server-only";
import { appVertical, configuredRootDomain, verticalFromHost, type VerticalId } from "@/lib/verticals/registry";

/** Subdomain của một yêu cầu API (cùng cách nhận ra với middleware; route API không qua middleware nên tự đọc host). */
export function requestVertical(req: Request): VerticalId | null {
  const h = req.headers;
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host");
  return appVertical(verticalFromHost(host, configuredRootDomain(), process.env.VERTICAL));
}
