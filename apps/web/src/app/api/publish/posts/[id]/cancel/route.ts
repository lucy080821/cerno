import { NextResponse } from "next/server";
import { guard, jsonError } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Huỷ bài chưa đăng (nháp, hẹn giờ, lỗi). Bài đang đăng/đã đăng không huỷ được (gỡ bài thì gỡ trên nền tảng). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const { data, error } = await createAdminClient()
    .from("social_posts")
    .update({ status: "canceled", next_attempt_at: null, lease_until: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .in("status", ["draft", "scheduled", "failed"])
    .select("id");
  if (error) return jsonError("Không huỷ được", 500);
  if (!data?.length) return jsonError("Bài này không huỷ được (đang đăng hoặc đã đăng).", 409);
  return NextResponse.json({ ok: true });
}
