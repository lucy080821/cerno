import { NextResponse } from "next/server";
import { isPixabayCdn } from "@/lib/publish/pixabay";
import { guard, jsonError } from "@/lib/server/publish/http";
import { createRateLimiter } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const limiter = createRateLimiter(40, 60_000);
/** B-roll dùng bản nhẹ (tiny/small): đủ rộng cho bản small dài. */
const MAX_BYTES = 120 * 1024 * 1024;

/**
 * Tải một video B-roll hoặc ảnh từ cdn.pixabay.com qua máy chủ Cerno (CDN của Pixabay không mở CORS nên trình duyệt không đọc được byte để ghép).
 * Chỉ nhận link của cdn.pixabay.com; cần đăng nhập.
 */
export async function GET(req: Request) {
  const auth = await guard(req, { limiter });
  if (auth instanceof NextResponse) return auth;
  const u = new URL(req.url).searchParams.get("u") ?? "";
  if (!isPixabayCdn(u) || !/\.(mp4|jpe?g)$/i.test(new URL(u).pathname)) return jsonError("Link không hợp lệ", 400);
  let res: Response;
  try {
    res = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(90_000), cache: "no-store" });
  } catch {
    return jsonError("Không tải được video từ Pixabay.", 502);
  }
  const len = Number(res.headers.get("content-length") ?? "0");
  if (!res.ok || !res.body) return jsonError("Không tải được video từ Pixabay.", 502);
  if (len > MAX_BYTES) return jsonError("Video B-roll quá lớn.", 413);
  const isImage = /\.jpe?g$/i.test(new URL(u).pathname);
  return new NextResponse(res.body, {
    headers: {
      "content-type": isImage ? "image/jpeg" : "video/mp4",
      ...(len ? { "content-length": String(len) } : {}),
      "cache-control": "private, max-age=86400",
      "x-robots-tag": "noindex",
    },
  });
}
