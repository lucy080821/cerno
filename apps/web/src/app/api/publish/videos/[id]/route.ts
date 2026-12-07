import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { removeObjects, removeVideoCovers, signedUrl, thumbPath } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Link xem video (1 giờ) để xem trước trong màn soạn bài. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const { data: row } = await auth.supabase.from("social_videos").select("storage_path").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!row) return jsonError("Không tìm thấy video", 404);
  const url = await signedUrl(createAdminClient(), row.storage_path as string | null);
  return NextResponse.json({ url });
}

const Patch = z.object({
  title: z.string().trim().max(200).optional(),
  note: z.string().max(2000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});

/** Sửa tên, ghi chú, thẻ (qua RLS bằng client của người dùng). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = Patch.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { data, error } = await auth.supabase
    .from("social_videos")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .select("id");
  if (error || !data?.length) return jsonError("Không lưu được", error ? 500 : 404);
  return NextResponse.json({ ok: true });
}

/**
 * Xoá video: file trên Storage (không tự xoá theo DB) + dòng DB (bài đăng xoá theo). Bài ĐÃ đăng trên nền tảng KHÔNG bị gỡ.
 * Không cho xoá khi có bài đang đăng dở.
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const admin = createAdminClient();
  const { data: row } = await admin.from("social_videos").select("id, storage_path, thumbnail_path").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!row) return jsonError("Không tìm thấy video", 404);
  const { count } = await admin.from("social_posts").select("id", { count: "exact", head: true }).eq("video_id", id).in("status", ["publishing", "processing"]);
  if ((count ?? 0) > 0) return jsonError("Video đang được đăng, đợi xong rồi hãy xoá.", 409);
  await removeObjects(admin, [row.storage_path as string | null, (row.thumbnail_path as string | null) ?? thumbPath(auth.workspaceId, id)]).catch(() => undefined);
  await removeVideoCovers(admin, auth.workspaceId, id).catch(() => undefined);
  const { error } = await admin.from("social_videos").delete().eq("id", id);
  if (error) return jsonError("Không xoá được video", 500);
  return NextResponse.json({ ok: true });
}
