import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { vnLocalToIso } from "@/lib/publish/types";
import { reschedulePost } from "@/lib/server/publish/posts";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Input = z.object({ scheduledAt: z.string().datetime({ offset: true }).optional(), local: z.string().optional() });

/** Đổi giờ đăng của bài đã hẹn (kéo thả trên lịch); bài đã hẹn trên YouTube/Facebook thì đổi giờ ở đó luôn. Nội dung sửa ở màn soạn bài (POST /api/publish/posts). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = Input.safeParse(await readJson(req));
  const at = parsed.success ? (parsed.data.scheduledAt ?? (parsed.data.local ? vnLocalToIso(parsed.data.local) : null)) : null;
  if (!at) return jsonError("Giờ không hợp lệ", 400);
  if (Date.parse(at) < Date.now() - 60_000) return jsonError("Giờ đăng đã qua, hãy chọn giờ khác.", 400);
  const r = await reschedulePost(createAdminClient(), auth.workspaceId, id, at);
  if (r) return jsonError(r.error, r.status);
  return NextResponse.json({ ok: true });
}
