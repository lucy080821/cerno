import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { requestOrigin } from "@/lib/auth/public-origin";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { BillingError, startCheckout } from "@/lib/server/billing/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limited = createRateLimiter(6, 60_000);
const NO_STORE = { "cache-control": "private, no-store" };

/** Bấm "Nâng cấp": tạo đơn và trả về link thanh toán PayOS. Chỉ chủ workspace. */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít phút." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  const { data: ws } = await supabase.from("workspaces").select("owner_id").eq("id", member.workspaceId).maybeSingle();
  if (ws?.owner_id !== auth.user.id) return NextResponse.json({ error: "Chỉ chủ workspace mới nâng cấp được gói." }, { status: 403 });
  try {
    const out = await startCheckout({ admin: createAdminClient(), workspaceId: member.workspaceId, userId: auth.user.id, origin: requestOrigin(req) });
    return NextResponse.json(out, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status, headers: NO_STORE });
    console.error("[api/billing/checkout]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không tạo được đơn, thử lại sau.", code: "error" }, { status: 502, headers: NO_STORE });
  }
}
