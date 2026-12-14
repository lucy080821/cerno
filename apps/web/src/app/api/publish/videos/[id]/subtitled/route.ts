import { NextResponse } from "next/server";
import { MAX_STORAGE_OBJECT_BYTES } from "@/lib/limits";
import { guard, jsonError } from "@/lib/server/publish/http";
import { checkStorageRoom } from "@/lib/server/publish/quota";
import { objectSize, removeObjects, subtitledPath, VIDEO_BUCKET } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NEED_MIGRATION = "Phụ đề cần chạy migration 0038_video_subtitles.sql trên Supabase.";

async function ownVideo(admin: ReturnType<typeof createAdminClient>, id: string, workspaceId: string) {
  const { data } = await admin.from("social_videos").select("id, status").eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  return data as { id: string; status: string } | null;
}

/**
 * Bước 1 tải bản video ĐÃ IN PHỤ ĐỀ (làm ở trình duyệt): link tải lên có chữ ký tới `<workspace>/<video>-sub.mp4`.
 * Video gốc giữ nguyên. Trình duyệt gửi file thẳng lên Storage rồi gọi PUT để máy chủ kiểm và ghi nhận.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const admin = createAdminClient();
  if (!(await ownVideo(admin, id, auth.workspaceId))) return jsonError("Không tìm thấy video", 404);
  // Chưa biết dung lượng bản in: chỉ chặn khi thư viện đã đầy; kiểm lại chính xác ở bước PUT.
  const full = await checkStorageRoom(admin, auth.workspaceId, 1);
  if (full) return jsonError(full.message, 403, { code: full.code });
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUploadUrl(subtitledPath(auth.workspaceId, id), { upsert: true });
  if (error || !data) return jsonError("Không tạo được link tải lên.", 500);
  return NextResponse.json({ upload: data.signedUrl });
}

/** Bước 2: kiểm file đã lên Storage và đúng dung lượng, rồi ghi nhận bản có phụ đề của video. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const admin = createAdminClient();
  if (!(await ownVideo(admin, id, auth.workspaceId))) return jsonError("Không tìm thấy video", 404);
  const path = subtitledPath(auth.workspaceId, id);
  const size = await objectSize(admin, path);
  if (!size) return jsonError("Chưa thấy file video có phụ đề trên máy chủ, hãy thử lại.", 400);
  if (size > MAX_STORAGE_OBJECT_BYTES) {
    await removeObjects(admin, [path]);
    return jsonError(`Bản có phụ đề lớn hơn ${MAX_STORAGE_OBJECT_BYTES / 1024 / 1024} MB. Hãy in lại ở chất lượng nhẹ hơn.`, 413);
  }
  const full = await checkStorageRoom(admin, auth.workspaceId, size);
  if (full) {
    await removeObjects(admin, [path]);
    return jsonError(full.message, 403, { code: full.code });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from("social_videos").update({ subtitled_path: path, subtitled_size: size, subtitled_at: now, updated_at: now }).eq("id", id);
  if (error?.code === "42703" || /subtitled/.test(error?.message ?? "")) return jsonError(NEED_MIGRATION, 409, { migrationNeeded: true });
  if (error) return jsonError("Không lưu được video có phụ đề", 500);
  return NextResponse.json({ ok: true, size });
}

/** Xoá bản có phụ đề (video gốc giữ nguyên). Bài đang đăng dở thì không cho xoá. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const admin = createAdminClient();
  if (!(await ownVideo(admin, id, auth.workspaceId))) return jsonError("Không tìm thấy video", 404);
  const { count } = await admin.from("social_posts").select("id", { count: "exact", head: true }).eq("video_id", id).in("status", ["publishing", "processing"]);
  if ((count ?? 0) > 0) return jsonError("Video đang được đăng, đợi xong rồi hãy xoá bản có phụ đề.", 409);
  await removeObjects(admin, [subtitledPath(auth.workspaceId, id)]).catch(() => undefined);
  const now = new Date().toISOString();
  const { error } = await admin.from("social_videos").update({ subtitled_path: null, subtitled_size: null, subtitled_at: null, updated_at: now }).eq("id", id);
  if (error && error.code !== "42703") return jsonError("Không xoá được", 500);
  return NextResponse.json({ ok: true });
}
