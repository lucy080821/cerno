import { NextResponse } from "next/server";
import { z } from "zod";
import { STUDIO_KEYS } from "@/lib/publish/yt-extras";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Input = z.object({ key: z.enum(STUDIO_KEYS), done: z.boolean() });

/** Người dùng tick "đã làm ở YouTube Studio" (liên quan, ghim, thẻ, end screen). Lưu ở `options.studio`; dùng service role vì bài đã đăng không còn sửa được qua RLS. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const admin = createAdminClient();
  const { data: post } = await admin.from("social_posts").select("options, platform").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!post || post.platform !== "youtube") return jsonError("Không tìm thấy bài YouTube", 404);
  const options = (post.options ?? {}) as Record<string, unknown>;
  const studio = { ...((options.studio as Record<string, boolean> | undefined) ?? {}), [parsed.data.key]: parsed.data.done };
  const { error } = await admin.from("social_posts").update({ options: { ...options, studio } }).eq("id", id).eq("workspace_id", auth.workspaceId);
  if (error) return jsonError("Không lưu được", 500);
  return NextResponse.json({ ok: true, studio });
}
