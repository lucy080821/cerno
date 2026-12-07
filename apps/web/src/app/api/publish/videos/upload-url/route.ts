import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_SOCIAL_VIDEOS, MAX_VIDEO_BYTES } from "@/lib/limits";
import { guard, jsonError, missingTable, MIGRATION_MSG, readJson } from "@/lib/server/publish/http";
import { ALLOWED_VIDEO_MIME, thumbPath, VIDEO_BUCKET, videoPath } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Input = z.object({
  filename: z.string().max(300),
  size: z.number().int().positive(),
  mime: z.string().max(100),
  title: z.string().max(200).optional(),
});

/**
 * Bước 1 của tải video: tạo dòng `social_videos` (trạng thái uploading) và link tải lên có chữ ký cho video + ảnh thu nhỏ.
 * Trình duyệt gửi file THẲNG lên Supabase Storage (file lớn không đi qua Next.js), xong gọi .../complete.
 */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { filename, size, mime, title } = parsed.data;
  const ext = ALLOWED_VIDEO_MIME[mime];
  if (!ext) return jsonError("Chỉ nhận video MP4, MOV hoặc WebM.", 400);
  if (size > MAX_VIDEO_BYTES) return jsonError(`Video lớn hơn ${MAX_VIDEO_BYTES / 1024 / 1024} MB.`, 413);

  const admin = createAdminClient();
  const { count, error: countErr } = await admin.from("social_videos").select("id", { count: "exact", head: true }).eq("workspace_id", auth.workspaceId);
  if (countErr) return missingTable(countErr) ? jsonError(MIGRATION_MSG, 409, { migrationNeeded: true }) : jsonError("Không tạo được video", 500);
  if ((count ?? 0) >= MAX_SOCIAL_VIDEOS) return jsonError(`Đã đạt giới hạn ${MAX_SOCIAL_VIDEOS} video. Xoá bớt video cũ để tải thêm.`, 403);

  const id = randomUUID();
  const path = videoPath(auth.workspaceId, id, ext);
  const thumb = thumbPath(auth.workspaceId, id);
  const name = (title?.trim() || filename.replace(/\.[^.]+$/, "")).slice(0, 200);
  const { error } = await admin.from("social_videos").insert({
    id,
    workspace_id: auth.workspaceId,
    created_by: auth.user.id,
    title: name,
    storage_path: path,
    mime,
    status: "uploading",
  });
  if (error) return jsonError("Không tạo được video", 500);
  const bucket = admin.storage.from(VIDEO_BUCKET);
  const [v, t] = await Promise.all([bucket.createSignedUploadUrl(path), bucket.createSignedUploadUrl(thumb)]);
  if (v.error || !v.data) {
    await admin.from("social_videos").delete().eq("id", id);
    return jsonError("Không tạo được link tải lên. Kiểm tra bucket social-videos đã được tạo (migration 0036).", 500);
  }
  return NextResponse.json({ videoId: id, upload: v.data.signedUrl, thumbUpload: t.data?.signedUrl ?? null });
}
