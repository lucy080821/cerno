import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { isEditable, vnLocalToIso, type PostStatus } from "@/lib/publish/types";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Input = z.object({ scheduledAt: z.string().datetime({ offset: true }).optional(), local: z.string().optional() });

/** Đổi giờ đăng của bài đã hẹn (kéo thả trên lịch). Nội dung sửa ở màn soạn bài (POST /api/publish/posts). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = Input.safeParse(await readJson(req));
  const at = parsed.success ? (parsed.data.scheduledAt ?? (parsed.data.local ? vnLocalToIso(parsed.data.local) : null)) : null;
  if (!at) return jsonError("Giờ không hợp lệ", 400);
  if (Date.parse(at) < Date.now() - 60_000) return jsonError("Giờ đăng đã qua, hãy chọn giờ khác.", 400);
  const admin = createAdminClient();
  const { data: post } = await admin.from("social_posts").select("status").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!post) return jsonError("Không tìm thấy bài đăng", 404);
  if (post.status !== "scheduled" || !isEditable(post.status as PostStatus)) return jsonError("Chỉ đổi giờ được bài đang hẹn giờ.", 409);
  const { error } = await admin.from("social_posts").update({ scheduled_at: at, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "scheduled");
  if (error) return jsonError("Không lưu được", 500);
  return NextResponse.json({ ok: true });
}
