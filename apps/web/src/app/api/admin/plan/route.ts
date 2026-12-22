import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { readJson } from "@/lib/server/read-body";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_MS = 30 * 86_400_000;

/**
 * Đổi gói một workspace. Body: { workspaceId, plan: "free" | "paid", months?: 1..24 (cộng dồn từ ngày hết hạn hiện tại nếu còn), never?: true (không hết hạn) }.
 * Hạ về free thì xoá hạn. Mọi thay đổi vào nhật ký.
 */
export async function PATCH(request: Request) {
  const g = await adminApi(request, "plan.edit");
  if ("response" in g) return g.response;
  const b = (await readJson(request)) as { workspaceId?: unknown; plan?: unknown; months?: unknown; never?: unknown } | null;
  const id = typeof b?.workspaceId === "string" ? b.workspaceId : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Workspace không hợp lệ." }, { status: 400 });
  if (b?.plan !== "free" && b?.plan !== "paid") return NextResponse.json({ error: "Gói phải là free hoặc paid." }, { status: 400 });
  const db = createAdminClient();
  const { data: w } = await db.from("workspaces").select("plan, plan_until").eq("id", id).maybeSingle();
  if (!w) return NextResponse.json({ error: "Không tìm thấy workspace." }, { status: 404 });

  let plan_until: string | null = null;
  if (b.plan === "paid" && b.never !== true) {
    const months = Number(b.months);
    if (!Number.isInteger(months) || months < 1 || months > 24) return NextResponse.json({ error: "Số tháng phải từ 1 đến 24." }, { status: 400 });
    const cur = w.plan === "paid" && w.plan_until ? Date.parse(w.plan_until) : 0;
    plan_until = new Date(Math.max(Date.now(), cur) + months * MONTH_MS).toISOString();
  }
  const { error } = await db.from("workspaces").update({ plan: b.plan, plan_until, plan_reminded_for: null }).eq("id", id);
  if (error) return NextResponse.json({ error: "Không cập nhật được gói." }, { status: 500 });
  await audit(g.admin, "plan.set", id, { before: { plan: w.plan, plan_until: w.plan_until }, after: { plan: b.plan, plan_until } });
  return NextResponse.json({ ok: true, plan: b.plan, plan_until });
}
