import { NextResponse } from "next/server";
import { mediaSecret, verifyMedia } from "@/lib/publish/media-token";
import { parseRange, splitStored } from "@/lib/publish/parts";
import { VIDEO_BUCKET, storedReader } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ảnh tối đa (khớp MAX_IMAGE_BYTES ở lib/limits.ts, cộng chút dư). */
const MAX = 12 * 1024 * 1024;

const HEADERS = { "cache-control": "private, no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" };
const VIDEO_TYPE: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

/**
 * Proxy file trong kho riêng tư qua tên miền Cerno. KHÔNG cần đăng nhập: mã HMAC trên đường dẫn chỉ mở đúng một file và hết hạn sau vài
 * giờ (lib/publish/media-token.ts). Sai mã hay hết hạn đều trả 404.
 *  - Ảnh JPEG: cho nền tảng kéo ảnh từ link (TikTok photo mode chỉ nhận tên miền đã xác minh).
 *  - Video: cho TikTok kéo file từ link; video lưu nhiều phần (gói Free của Supabase chặn 50 MB/file) được ghép lại, hỗ trợ Range để
 *    trình duyệt tua được và để Facebook kéo file qua `file_url`.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let media: { path: string; size: number | null } | null = null;
  try {
    media = verifyMedia(token, mediaSecret());
  } catch {
    media = null;
  }
  if (!media) return new NextResponse("Not found", { status: 404 });
  const admin = createAdminClient();

  if (media.size !== null) {
    const size = media.size;
    const range = parseRange(req.headers.get("range"), size);
    if (range === "invalid") return new NextResponse(null, { status: 416, headers: { ...HEADERS, "content-range": `bytes */${size}` } });
    const [start, end] = range ?? [0, size];
    const ext = splitStored(media.path).path.split(".").pop() ?? "mp4";
    const body = storedReader(admin, media.path, size).stream(start, end, req.signal);
    return new NextResponse(body, {
      status: range ? 206 : 200,
      headers: {
        ...HEADERS,
        "content-type": VIDEO_TYPE[ext] ?? "video/mp4",
        "content-length": String(end - start),
        "accept-ranges": "bytes",
        ...(range ? { "content-range": `bytes ${start}-${end - 1}/${size}` } : {}),
      },
    });
  }

  const { data, error } = await admin.storage.from(VIDEO_BUCKET).download(media.path);
  if (error || !data || data.size > MAX) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(await data.arrayBuffer(), {
    headers: { ...HEADERS, "content-type": "image/jpeg", "content-length": String(data.size) },
  });
}
