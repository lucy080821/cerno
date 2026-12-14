import { NextResponse } from "next/server";
import { PLAN_LIMITS } from "@/lib/limits";
import { guard } from "@/lib/server/publish/http";
import { mediaUsage } from "@/lib/server/publish/quota";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Gói hiện tại và mức đã dùng: số kênh đăng bài, dung lượng thư viện (thanh bên, tab Tài khoản, hộp thoại tải lên). */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const u = await mediaUsage(createAdminClient(), auth.workspaceId);
  const l = PLAN_LIMITS[u.plan];
  return NextResponse.json({
    plan: u.plan,
    planLabel: l.label,
    channels: { used: u.channels, max: l.maxChannels },
    storage: { used: u.storageBytes, max: l.storageBytes },
  });
}
