import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/server/session-user";
import { membershipOf } from "@/lib/server/profit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "private, no-store" };

/** Trạng thái một đơn (trang trở về sau khi thanh toán). Chỉ thành viên của workspace đó thấy đơn (RLS). */
export async function GET(req: Request) {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  const order = Number(new URL(req.url).searchParams.get("order"));
  if (!Number.isSafeInteger(order) || order <= 0) return NextResponse.json({ error: "Mã đơn không hợp lệ" }, { status: 400 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  const { data: pay } = await supabase.from("payments").select("status, amount_vnd, paid_at").eq("order_code", order).maybeSingle();
  if (!pay) return NextResponse.json({ error: "Không tìm thấy đơn" }, { status: 404 });
  const { data: ws } = await supabase.from("workspaces").select("plan, plan_until").eq("id", member.workspaceId).maybeSingle();
  return NextResponse.json({ status: pay.status, paidAt: pay.paid_at, planUntil: ws?.plan_until ?? null, plan: ws?.plan ?? "free" }, { headers: NO_STORE });
}
