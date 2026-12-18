import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from "@/lib/limits";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { checkStorageRoom } from "@/lib/server/publish/quota";
import { headBytes, objectSize, removeObjects, storedSize, thumbPath } from "@/lib/server/publish/storage";
import { isJpeg } from "@/lib/publish/frames";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Input = z.object({
  duration: z.number().nonnegative().max(24 * 3600).nullable().optional(),
  width: z.number().int().nonnegative().max(20000).nullable().optional(),
  height: z.number().int().nonnegative().max(20000).nullable().optional(),
  thumbnail: z.boolean().optional(),
});

/**
 * Bước 2 của tải video: kiểm file đã có trên Storage và đúng dung lượng, lưu thông tin (thời lượng, khung hình đọc ở trình duyệt),
 * chuyển sang `ready`. File không có thì đánh dấu lỗi.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const admin = createAdminClient();
  let res = await admin.from("social_videos").select("id, storage_path, status, kind").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (res.error?.code === "42703") res = await admin.from("social_videos").select("id, storage_path, status").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  const row = res.data as { id: string; storage_path: string | null; status: string; kind?: string } | null;
  if (!row?.storage_path) return jsonError("Không tìm thấy video", 404);
  const size = row.kind === "image" ? await objectSize(admin, row.storage_path) : await storedSize(admin, row.storage_path);
  if (size === null) {
    await admin.from("social_videos").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", id);
    return jsonError("Chưa thấy file video trên máy chủ, hãy tải lại.", 400);
  }
  if (size > (row.kind === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES)) {
    await removeObjects(admin, [row.storage_path as string]);
    await admin.from("social_videos").delete().eq("id", id);
    return jsonError("Video vượt dung lượng cho phép.", 413);
  }
  // Hạn mức theo gói tính theo dung lượng THẬT: `upload-url` chỉ tin số byte do trình duyệt khai nên khai thấp rồi tải lớn là lách được.
  if (row.status !== "ready") {
    const full = await checkStorageRoom(admin, auth.workspaceId, size);
    if (full) {
      await removeObjects(admin, [row.storage_path as string, thumbPath(auth.workspaceId, id)]);
      await admin.from("social_videos").delete().eq("id", id);
      return jsonError(full.message, 403, { code: full.code });
    }
  }
  // Ảnh phải đúng là JPEG (không tin loại MIME trình duyệt gửi): nền tảng nhận ảnh qua link sẽ đọc file này như ảnh.
  if (row.kind === "image") {
    const head = await headBytes(admin, row.storage_path as string);
    if (!head || !isJpeg(head)) {
      await removeObjects(admin, [row.storage_path as string, thumbPath(auth.workspaceId, id)]);
      await admin.from("social_videos").delete().eq("id", id);
      return jsonError("File tải lên không phải ảnh JPEG.", 400);
    }
  }
  const thumb = parsed.data.thumbnail ? thumbPath(auth.workspaceId, id) : null;
  const hasThumb = thumb ? (await objectSize(admin, thumb)) !== null : false;
  const { error } = await admin
    .from("social_videos")
    .update({
      status: "ready",
      size_bytes: size,
      duration_sec: parsed.data.duration ?? null,
      width: parsed.data.width ?? null,
      height: parsed.data.height ?? null,
      thumbnail_path: hasThumb ? thumb : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return jsonError("Không lưu được video", 500);
  return NextResponse.json({ ok: true });
}
