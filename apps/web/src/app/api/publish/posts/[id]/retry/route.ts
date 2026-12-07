import { NextResponse } from "next/server";
import { guard, jsonError } from "@/lib/server/publish/http";
import { readinessErrors, type PostDraft } from "@/lib/publish/types";
import { publishNow } from "@/lib/server/publish/posts";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Thử lại bài lỗi ngay bây giờ. Nếu lần trước đã tạo phiên trên nền tảng (`publish_ref`), lượt này chỉ hỏi trạng thái chứ không tải lại,
 * để không đăng trùng.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const admin = createAdminClient();
  const { data: post } = await admin
    .from("social_posts")
    .select("id, status, platform, connection_id, title, options, consent_at")
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .maybeSingle();
  if (!post) return jsonError("Không tìm thấy bài đăng", 404);
  if (post.status !== "failed") return jsonError("Chỉ thử lại được bài bị lỗi.", 409);
  const errs = readinessErrors({
    platform: post.platform as PostDraft["platform"],
    connectionId: post.connection_id as string | null,
    title: post.title as string,
    options: (post.options as Record<string, unknown>) ?? {},
    consent: !!post.consent_at,
  });
  if (errs.length) return jsonError(errs.join(". "), 400);
  const { error } = await admin
    .from("social_posts")
    .update({ status: "scheduled", scheduled_at: new Date().toISOString(), attempts: 0, next_attempt_at: null, last_error: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "failed");
  if (error) return jsonError("Không thử lại được", 500);
  await publishNow(admin, [id]);
  return NextResponse.json({ ok: true });
}
