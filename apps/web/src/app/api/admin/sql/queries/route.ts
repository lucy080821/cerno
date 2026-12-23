import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminApi, type OkAdmin } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { can } from "@/lib/admin/roles";
import { MAX_SQL } from "@/lib/admin/sql";
import { readJson } from "@/lib/server/read-body";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Truy vấn đã lưu dùng chung để xem; chỉ người tạo hoặc owner được sửa/xoá. */
async function editable(admin: OkAdmin, id: string): Promise<NextResponse | null> {
  const { data } = await createAdminClient().from("admin_sql_queries").select("created_by").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Không tìm thấy truy vấn." }, { status: 404 });
  if (data.created_by !== admin.userId && !can(admin.role, "team.manage")) return NextResponse.json({ error: "Chỉ người tạo hoặc chủ sở hữu được sửa truy vấn này." }, { status: 403 });
  return null;
}

/** Lưu truy vấn: { name, sql } tạo mới, có thêm { id } thì ghi đè. */
export async function POST(request: Request) {
  const g = await adminApi(request, "sql.run");
  if ("response" in g) return g.response;
  const b = (await readJson(request)) as { id?: unknown; name?: unknown; sql?: unknown } | null;
  const name = typeof b?.name === "string" ? b.name.trim().slice(0, 120) : "";
  const sql = typeof b?.sql === "string" ? b.sql.trim() : "";
  if (!name || !sql || sql.length > MAX_SQL) return NextResponse.json({ error: "Cần tên và câu SQL (không quá dài)." }, { status: 400 });
  const row = { name, sql, updated_at: new Date().toISOString() };
  const table = createAdminClient().from("admin_sql_queries");
  if (b?.id !== undefined) {
    if (typeof b.id !== "string" || !UUID.test(b.id)) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
    const denied = await editable(g.admin, b.id);
    if (denied) return denied;
    const { error } = await table.update(row).eq("id", b.id);
    return error ? NextResponse.json({ error: "Không lưu được." }, { status: 500 }) : NextResponse.json({ id: b.id });
  }
  const { data, error } = await table.insert({ ...row, created_by: g.admin.userId, created_by_email: g.admin.email }).select("id").single();
  return error ? NextResponse.json({ error: "Không lưu được." }, { status: 500 }) : NextResponse.json({ id: data.id });
}

/** Xoá truy vấn đã lưu: ?id=. */
export async function DELETE(request: Request) {
  const g = await adminApi(request, "sql.run");
  if ("response" in g) return g.response;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  const denied = await editable(g.admin, id);
  if (denied) return denied;
  const { data, error } = await createAdminClient().from("admin_sql_queries").delete().eq("id", id).select("name, sql").maybeSingle();
  if (error) return NextResponse.json({ error: "Không xoá được." }, { status: 500 });
  await audit(g.admin, "sql.query_delete", data?.name ?? id, { sql: data?.sql });
  return NextResponse.json({ ok: true });
}
