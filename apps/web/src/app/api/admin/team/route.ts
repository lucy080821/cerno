import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { isAdminRole } from "@/lib/admin/roles";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ownerCount(): Promise<number> {
  const { count } = await createAdminClient().from("admin_users").select("user_id", { count: "exact", head: true }).eq("role", "owner");
  return count ?? 0;
}

/** Thêm admin: { email, role }. Người đó phải đã có tài khoản Cerno. Chỉ owner. */
export async function POST(request: Request) {
  const g = await adminApi(request, "team.manage");
  if ("response" in g) return g.response;
  const b = (await request.json().catch(() => null)) as { email?: unknown; role?: unknown } | null;
  const email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return NextResponse.json({ error: "Email không hợp lệ." }, { status: 400 });
  if (!isAdminRole(b?.role)) return NextResponse.json({ error: "Vai trò không hợp lệ." }, { status: 400 });
  const db = createAdminClient();
  const { data: found } = await db.rpc("admin_find_user", { p_email: email });
  const u = (found as { id: string; email: string }[] | null)?.[0];
  if (!u) return NextResponse.json({ error: "Chưa có tài khoản Cerno với email này. Người đó cần đăng nhập Cerno một lần trước." }, { status: 404 });
  const { error } = await db.from("admin_users").upsert({ user_id: u.id, email: u.email, role: b.role, created_by: g.admin.userId }, { onConflict: "user_id" });
  if (error) return NextResponse.json({ error: "Không thêm được." }, { status: 500 });
  await audit(g.admin, "team.add", u.email, { role: b.role });
  return NextResponse.json({ ok: true });
}

/** Đổi vai trò: { userId, role }. Không hạ owner cuối cùng. */
export async function PATCH(request: Request) {
  const g = await adminApi(request, "team.manage");
  if ("response" in g) return g.response;
  const b = (await request.json().catch(() => null)) as { userId?: unknown; role?: unknown } | null;
  const id = typeof b?.userId === "string" ? b.userId : "";
  if (!UUID.test(id) || !isAdminRole(b?.role)) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  const db = createAdminClient();
  const { data: cur } = await db.from("admin_users").select("email, role").eq("user_id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "Không tìm thấy admin." }, { status: 404 });
  if (cur.role === "owner" && b.role !== "owner" && (await ownerCount()) <= 1) return NextResponse.json({ error: "Phải còn ít nhất một chủ sở hữu." }, { status: 409 });
  const { error } = await db.from("admin_users").update({ role: b.role }).eq("user_id", id);
  if (error) return NextResponse.json({ error: "Không đổi được vai trò." }, { status: 500 });
  await audit(g.admin, "team.role", cur.email, { before: cur.role, after: b.role });
  return NextResponse.json({ ok: true });
}

/** Xoá admin: ?id=<user_id>. Không xoá owner cuối cùng. */
export async function DELETE(request: Request) {
  const g = await adminApi(request, "team.manage");
  if ("response" in g) return g.response;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  const db = createAdminClient();
  const { data: cur } = await db.from("admin_users").select("email, role").eq("user_id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "Không tìm thấy admin." }, { status: 404 });
  if (cur.role === "owner" && (await ownerCount()) <= 1) return NextResponse.json({ error: "Phải còn ít nhất một chủ sở hữu." }, { status: 409 });
  const { error } = await db.from("admin_users").delete().eq("user_id", id);
  if (error) return NextResponse.json({ error: "Không xoá được." }, { status: 500 });
  await audit(g.admin, "team.remove", cur.email, { role: cur.role });
  return NextResponse.json({ ok: true });
}
