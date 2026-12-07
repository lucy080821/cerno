import "server-only";
import { timingSafeEqual } from "node:crypto";

/** `Authorization: Bearer <CRON_SECRET>` (≥ 16 ký tự, so sánh hằng thời gian). Chưa cấu hình thì từ chối hết. */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}
