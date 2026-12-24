import { NextResponse } from "next/server";
import { CreatePostsInput } from "@/lib/publish/types";
import { guard, jsonError, missingTable, readJson } from "@/lib/server/publish/http";
import { PostError } from "@/lib/server/publish/posts";
import { createReview, latestReview } from "@/lib/server/publish/reviews";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function current(workspaceId: string, videoId: string) {
  const r = await latestReview(createAdminClient(), workspaceId, videoId);
  if (!("error" in r)) return NextResponse.json(r);
  return missingTable(r.error) ? jsonError("Link duyệt bài cần chạy migration 0057_post_reviews.sql trên Supabase.", 409, { migrationNeeded: true }) : jsonError("Không đọc được link duyệt", 500);
}

/** Lần gửi khách duyệt mới nhất của ?video=. */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const video = new URL(req.url).searchParams.get("video") ?? "";
  if (!UUID.test(video)) return jsonError("Yêu cầu không hợp lệ", 400);
  return current(auth.workspaceId, video);
}

/** Gửi khách duyệt: lưu bài (giữ ở nháp, có giờ hẹn) và tạo link. */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = CreatePostsInput.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Yêu cầu không hợp lệ", 400);
  // Kiểm bảng TRƯỚC khi đổi bài sang nháp.
  const before = await current(auth.workspaceId, parsed.data.videoId);
  if (!before.ok) return before;
  try {
    await createReview(createAdminClient(), { workspaceId: auth.workspaceId, userId: auth.user.id, videoId: parsed.data.videoId, drafts: parsed.data.posts });
  } catch (e) {
    if (e instanceof PostError) return jsonError(e.message, e.status, e.code ? { code: e.code } : undefined);
    console.error("[api/publish/reviews]", e instanceof Error ? e.message : e);
    return jsonError("Không tạo được link duyệt", 500);
  }
  return current(auth.workspaceId, parsed.data.videoId);
}

/** Thu hồi link ?id=. Bài vẫn là bản nháp (hoặc giữ lịch nếu khách đã duyệt). */
export async function DELETE(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return jsonError("Yêu cầu không hợp lệ", 400);
  const { error } = await createAdminClient().from("post_reviews").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", auth.workspaceId).is("revoked_at", null);
  return error ? jsonError("Không thu hồi được link", 500) : NextResponse.json({ ok: true });
}
