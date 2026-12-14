import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_IMAGE_BYTES, MAX_SOCIAL_IMAGES, MAX_SOCIAL_VIDEOS, MAX_VIDEO_BYTES } from "@/lib/limits";
import { STORAGE_PART_BYTES, partCount, partObjects, withParts } from "@/lib/publish/parts";
import { guard, jsonError, missingTable, MIGRATION_MSG, readJson } from "@/lib/server/publish/http";
import { checkStorageRoom } from "@/lib/server/publish/quota";
import { ALLOWED_VIDEO_MIME, imagePath, thumbPath, VIDEO_BUCKET, videoPath } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Input = z.object({
  filename: z.string().max(300),
  size: z.number().int().positive(),
  mime: z.string().max(100),
  title: z.string().max(200).optional(),
  /** "image" = thư viện ảnh (trình duyệt đã đổi ảnh sang JPEG). */
  kind: z.enum(["video", "image"]).default("video"),
});

/**
 * Bước 1 của tải video/ảnh: tạo dòng `social_videos` (trạng thái uploading) và link tải lên có chữ ký cho file + ảnh thu nhỏ.
 * Trình duyệt gửi file THẲNG lên Supabase Storage (file lớn không đi qua Next.js), xong gọi .../complete.
 */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { filename, size, mime, title, kind } = parsed.data;
  const image = kind === "image";
  const ext = image ? (mime === "image/jpeg" ? "jpg" : null) : ALLOWED_VIDEO_MIME[mime];
  if (!ext) return jsonError(image ? "Ảnh phải ở dạng JPEG." : "Chỉ nhận video MP4, MOV hoặc WebM.", 400);
  if (image && size > MAX_IMAGE_BYTES) return jsonError(`Ảnh lớn hơn ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`, 413);
  if (!image && size > MAX_VIDEO_BYTES) return jsonError(`Video lớn hơn ${MAX_VIDEO_BYTES / 1024 / 1024 / 1024} GB.`, 413);

  const admin = createAdminClient();
  const full = await checkStorageRoom(admin, auth.workspaceId, size);
  if (full) return jsonError(full.message, 403, { code: full.code });
  let countQ = admin.from("social_videos").select("id", { count: "exact", head: true }).eq("workspace_id", auth.workspaceId);
  if (image) countQ = countQ.eq("kind", "image");
  let { count, error: countErr } = await countQ;
  // Chưa chạy migration 0040: video vẫn tải lên được như cũ, ảnh thì báo cần migration.
  if (countErr?.code === "42703") {
    if (image) return jsonError("Cần chạy migration 0040_linkedin_images.sql trên Supabase để dùng thư viện ảnh.", 409, { migrationNeeded: true });
    ({ count, error: countErr } = await admin.from("social_videos").select("id", { count: "exact", head: true }).eq("workspace_id", auth.workspaceId));
  } else if (!image && !countErr) {
    ({ count, error: countErr } = await admin.from("social_videos").select("id", { count: "exact", head: true }).eq("workspace_id", auth.workspaceId).eq("kind", "video"));
  }
  if (countErr) return missingTable(countErr) ? jsonError(MIGRATION_MSG, 409, { migrationNeeded: true }) : jsonError("Không tạo được mục mới", 500);
  const max = image ? MAX_SOCIAL_IMAGES : MAX_SOCIAL_VIDEOS;
  if ((count ?? 0) >= max)
    return jsonError(image ? `Đã đạt giới hạn ${max} ảnh. Xoá bớt ảnh cũ để tải thêm.` : `Đã đạt giới hạn ${max} video. Xoá bớt video cũ để tải thêm.`, 403);

  const id = randomUUID();
  // Video lớn hơn một phần được lưu thành nhiều object (gói Free của Supabase chặn 50 MB/file, xem lib/publish/parts.ts).
  const path = image ? imagePath(auth.workspaceId, id, randomBytes(4).toString("hex")) : withParts(videoPath(auth.workspaceId, id, ext), partCount(size));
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
    ...(image ? { kind: "image" } : {}),
  });
  if (error) return jsonError("Không tạo được mục mới", 500);
  const bucket = admin.storage.from(VIDEO_BUCKET);
  const [parts, t] = await Promise.all([Promise.all(partObjects(path).map((p) => bucket.createSignedUploadUrl(p))), bucket.createSignedUploadUrl(thumb)]);
  if (parts.some((v) => v.error || !v.data)) {
    await admin.from("social_videos").delete().eq("id", id);
    return jsonError("Không tạo được link tải lên. Kiểm tra bucket social-videos đã được tạo (migration 0036).", 500);
  }
  const uploads = parts.map((v) => v.data!.signedUrl);
  // `upload` giữ cho file đơn (ảnh, video nhỏ); video nhiều phần gửi lần lượt từng đoạn `partBytes` vào `uploads`.
  return NextResponse.json({ videoId: id, upload: uploads[0], uploads, partBytes: STORAGE_PART_BYTES, thumbUpload: t.data?.signedUrl ?? null });
}
