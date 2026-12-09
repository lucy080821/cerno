import { NextResponse } from "next/server";
import { mediaSecret, verifyMediaToken } from "@/lib/publish/media-token";
import { VIDEO_BUCKET } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ảnh tối đa (khớp MAX_IMAGE_BYTES ở lib/limits.ts, cộng chút dư). */
const MAX = 12 * 1024 * 1024;

/**
 * Proxy ảnh cho nền tảng kéo ảnh từ link (TikTok photo mode chỉ nhận tên miền đã xác minh). KHÔNG cần đăng nhập: mã HMAC trên đường dẫn
 * chỉ mở đúng một ảnh và hết hạn sau vài giờ (lib/publish/media-token.ts). Sai mã hay hết hạn đều trả 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let path: string | null = null;
  try {
    path = verifyMediaToken(token, mediaSecret());
  } catch {
    path = null;
  }
  if (!path) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await createAdminClient().storage.from(VIDEO_BUCKET).download(path);
  if (error || !data || data.size > MAX) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(await data.arrayBuffer(), {
    headers: {
      "content-type": "image/jpeg",
      "content-length": String(data.size),
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
      "referrer-policy": "no-referrer",
    },
  });
}
