import { NextResponse } from "next/server";
import { guard, jsonError } from "@/lib/server/publish/http";
import { cancelPost } from "@/lib/server/publish/posts";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Huỷ bài chưa đăng (nháp, hẹn giờ, lỗi). Bài đã hẹn trên YouTube/Facebook thì xoá video đã hẹn ở đó trước; xoá không được vẫn huỷ
 * trong Cerno và trả `warning` để người dùng tự xoá trên nền tảng. Bài đang đăng/đã đăng không huỷ được.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  try {
    const r = await cancelPost(createAdminClient(), auth.workspaceId, id);
    if (!r.ok) return jsonError("Bài này không huỷ được (đang đăng hoặc đã đăng).", 409);
    return NextResponse.json({ ok: true, warning: r.warning ?? null });
  } catch {
    return jsonError("Không huỷ được", 500);
  }
}
