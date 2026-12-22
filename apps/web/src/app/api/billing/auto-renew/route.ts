import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/server/session-user";
import { membershipOf } from "@/lib/server/profit";
import { readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "private, no-store" };

async function ctx() {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth;
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return { response: NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 }) };
  const { data: ws } = await supabase.from("workspaces").select("owner_id, plan, plan_until, auto_renew").eq("id", member.workspaceId).maybeSingle();
  return { user: auth.user, workspaceId: member.workspaceId, ws };
}

/** Trạng thái gói và tự gia hạn của workspace (thành viên nào cũng xem được; chỉ chủ mới đổi được). */
export async function GET() {
  const c = await ctx();
  if ("response" in c) return c.response;
  const paid = c.ws?.plan === "paid";
  return NextResponse.json(
    { paid, planUntil: c.ws?.plan_until ?? null, autoRenew: c.ws?.auto_renew !== false, owner: c.ws?.owner_id === c.user.id },
    { headers: NO_STORE },
  );
}

/** Bật/tắt tự gia hạn. Tắt lúc nào cũng được: gói vẫn dùng đến hết `plan_until`. */
export async function PATCH(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const c = await ctx();
  if ("response" in c) return c.response;
  if (c.ws?.owner_id !== c.user.id) return NextResponse.json({ error: "Chỉ chủ workspace mới đổi được tự gia hạn." }, { status: 403 });
  const body = (await readJson(req)) as { autoRenew?: unknown } | null;
  if (typeof body?.autoRenew !== "boolean") return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  const { error } = await createAdminClient().from("workspaces").update({ auto_renew: body.autoRenew }).eq("id", c.workspaceId);
  if (error) return NextResponse.json({ error: "Chưa lưu được, thử lại sau.", code: "migrationNeeded" }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ autoRenew: body.autoRenew }, { headers: NO_STORE });
}
