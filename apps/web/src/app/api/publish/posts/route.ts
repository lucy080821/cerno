import { NextResponse } from "next/server";
import { CreatePostsInput } from "@/lib/publish/types";
import { guard, jsonError, missingTable, MIGRATION_MSG, readJson } from "@/lib/server/publish/http";
import { PostError, listPosts, publishNow, scheduleNative, upsertPosts } from "@/lib/server/publish/posts";
import { armUpcoming } from "@/lib/server/publish/precise";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const nowLimit = createRateLimiter(10, 10 * 60_000);
const isIso = (v: string | null) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);

/** Bài đăng (cho lịch + bảng trạng thái). ?from=&to= (ISO) lọc theo giờ hẹn/giờ đăng, ?video= theo một video. */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const q = new URL(req.url).searchParams;
  const video = q.get("video");
  const r = await listPosts(auth.supabase, auth.workspaceId, { from: isIso(q.get("from")), to: isIso(q.get("to")), videoId: video && /^[0-9a-f-]{36}$/i.test(video) ? video : undefined });
  if ("error" in r) return missingTable(r.error) ? jsonError(MIGRATION_MSG, 409, { migrationNeeded: true }) : jsonError("Không tải được bài đăng", 500);
  return NextResponse.json({ posts: r.posts });
}

/**
 * Lưu bài cho một video (1–3 nền tảng, mỗi nền tảng caption riêng): nháp, hẹn giờ, hoặc `now: true` = đăng ngay (nút "Đăng cả 3").
 * Đăng ngay chạy luôn trong yêu cầu này rồi trả trạng thái từng nền tảng. Lên lịch thì YouTube/Facebook được tải lên và hẹn giờ ngay.
 */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = CreatePostsInput.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Yêu cầu không hợp lệ", 400);
  if (parsed.data.now && nowLimit(auth.user.id)) return jsonError("Bạn đăng hơi nhiều, thử lại sau ít phút nhé.", 429);
  const admin = createAdminClient();
  try {
    const ids = await upsertPosts(admin, { workspaceId: auth.workspaceId, userId: auth.user.id, videoId: parsed.data.videoId, drafts: parsed.data.posts, now: parsed.data.now });
    if (parsed.data.now) await publishNow(admin, ids);
    // Lên lịch: YouTube/Facebook tải lên ngay và hẹn giờ trên chính nền tảng (TikTok để Cerno tự đăng lúc tới giờ).
    else {
      await scheduleNative(admin, ids);
      // Bài sắp tới giờ (vài phút nữa): đặt hẹn chính xác ngay.
      await armUpcoming(admin).catch(() => 0);
    }
    const r = await listPosts(auth.supabase, auth.workspaceId, { videoId: parsed.data.videoId });
    return NextResponse.json({ ids, posts: "posts" in r ? r.posts : [] });
  } catch (e) {
    if (e instanceof PostError) return jsonError(e.message, e.status, e.code ? { code: e.code } : undefined);
    console.error("[api/publish/posts]", e instanceof Error ? e.message : e);
    return jsonError("Không lưu được bài đăng", 500);
  }
}
