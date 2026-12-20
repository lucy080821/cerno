import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_IMAGE_BYTES } from "@/lib/limits";
import { isJpeg } from "@/lib/publish/frames";
import { MEDIA_PATH_RE } from "@/lib/publish/media-token";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { checkStorageRoom } from "@/lib/server/publish/quota";
import { headBytes, imagePath, objectSize, removeObjects, thumbPath, VIDEO_BUCKET } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lưu ĐÈ ảnh sau khi sửa trong trình sửa ảnh (lưu thành ảnh MỚI thì dùng luồng tải lên thường).
 * POST: xin link tải lên cho file mới (tên mới, ảnh cũ chưa bị đụng) + link ghi đè ảnh thu nhỏ.
 * PUT {path, width, height, thumbnail}: kiểm file mới (đúng thư mục, dung lượng, chữ ký JPEG) rồi đổi sang file mới và xoá file cũ.
 * Bài nháp/đã hẹn giờ do Cerno đăng sẽ dùng ảnh mới; bài đang đăng thì chặn.
 */
async function loadImage(req: Request, id: string) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const admin = createAdminClient();
  const { data, error } = await admin.from("social_videos").select("id, kind, status, storage_path, size_bytes").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (error?.code === "42703") return jsonError("Cần chạy migration 0040_linkedin_images.sql trên Supabase.", 409, { migrationNeeded: true });
  if (!data || data.kind !== "image") return jsonError("Không tìm thấy ảnh", 404);
  if (data.status !== "ready") return jsonError("Ảnh chưa tải xong.", 409);
  const { count } = await admin.from("social_posts").select("id", { count: "exact", head: true }).eq("video_id", id).in("status", ["publishing", "processing"]);
  if ((count ?? 0) > 0) return jsonError("Ảnh đang được đăng, đợi xong rồi hãy lưu đè.", 409);
  return { auth, admin, row: data as { id: string; storage_path: string | null; size_bytes: number | string | null } };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await loadImage(req, id);
  if (ctx instanceof NextResponse) return ctx;
  const parsed = z.object({ size: z.number().int().positive() }).safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  if (parsed.data.size > MAX_IMAGE_BYTES) return jsonError(`Ảnh lớn hơn ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`, 413);
  const path = imagePath(ctx.auth.workspaceId, id, randomBytes(4).toString("hex"));
  const bucket = ctx.admin.storage.from(VIDEO_BUCKET);
  const [up, th] = await Promise.all([bucket.createSignedUploadUrl(path), bucket.createSignedUploadUrl(thumbPath(ctx.auth.workspaceId, id), { upsert: true })]);
  if (up.error || !up.data) return jsonError("Không tạo được link tải lên", 500);
  return NextResponse.json({ path, upload: up.data.signedUrl, thumbUpload: th.data?.signedUrl ?? null });
}

const Done = z.object({
  path: z.string().max(200),
  width: z.number().int().positive().max(20000),
  height: z.number().int().positive().max(20000),
  thumbnail: z.boolean().optional(),
});

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await loadImage(req, id);
  if (ctx instanceof NextResponse) return ctx;
  const parsed = Done.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { path } = parsed.data;
  const ws = ctx.auth.workspaceId;
  if (!MEDIA_PATH_RE.test(path) || !path.startsWith(`${ws}/${id}-`) || path === ctx.row.storage_path) return jsonError("Đường dẫn ảnh không hợp lệ", 400);
  const size = await objectSize(ctx.admin, path);
  if (size === null) return jsonError("Chưa thấy ảnh mới trên máy chủ, hãy lưu lại.", 400);
  const head = await headBytes(ctx.admin, path);
  if (size > MAX_IMAGE_BYTES || !head || !isJpeg(head)) {
    await removeObjects(ctx.admin, [path]);
    return jsonError("Ảnh mới không hợp lệ (phải là JPEG, tối đa 10 MB).", 400);
  }
  // Chỉ phần TĂNG so với ảnh cũ tính vào hạn mức (ảnh cũ đang nằm trong dung lượng đã dùng).
  const room = await checkStorageRoom(ctx.admin, ws, Math.max(0, size - Number(ctx.row.size_bytes ?? 0)));
  if (room) {
    await removeObjects(ctx.admin, [path]);
    return jsonError(room.message, 403, { code: room.code });
  }
  const now = new Date().toISOString();
  const base = {
    storage_path: path,
    size_bytes: size,
    width: parsed.data.width,
    height: parsed.data.height,
    ...(parsed.data.thumbnail ? { thumbnail_path: thumbPath(ws, id) } : {}),
    updated_at: now,
  };
  // Nội dung ảnh đã đổi: bỏ mô tả hình ảnh và bản nháp caption AI cũ (đọc từ ảnh trước khi sửa).
  let { error } = await ctx.admin.from("social_videos").update({ ...base, analysis_status: "none", ai_draft: null, visual_summary: null }).eq("id", id);
  if (error?.code === "42703") ({ error } = await ctx.admin.from("social_videos").update(base).eq("id", id));
  if (error) {
    await removeObjects(ctx.admin, [path]);
    return jsonError("Không lưu được ảnh", 500);
  }
  await removeObjects(ctx.admin, [ctx.row.storage_path]).catch(() => undefined);
  return NextResponse.json({ ok: true, size });
}
