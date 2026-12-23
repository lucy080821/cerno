import { NextResponse } from "next/server";
import { z } from "zod";
import { AnnouncementInput } from "@/lib/notifications";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { readJson } from "@/lib/server/read-body";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const Id = z.string().uuid();

/** Tạo tin mới; có `id` thì sửa tin đó (giữ nguyên ai đã đọc). */
export async function POST(request: Request) {
  const g = await adminApi(request, "notify.edit");
  if ("response" in g) return g.response;
  const body = (await readJson(request)) as { id?: unknown } | null;
  const parsed = AnnouncementInput.safeParse(body);
  if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.");
  const id = body?.id === undefined ? null : Id.safeParse(body.id);
  if (id && !id.success) return bad("Tin không hợp lệ.");
  const { row, emails } = parsed.data;
  const db = createAdminClient();

  let target_users: string[] = [];
  if (emails.length) {
    const { data, error } = await db.rpc("admin_users_by_email", { p_emails: emails });
    if (error) return bad("Không tra được email. Kiểm tra migration 0053.", 500);
    const found = (data ?? []) as { id: string; email: string }[];
    const missing = emails.filter((e) => !found.some((f) => f.email === e));
    if (missing.length) return bad(`Chưa có tài khoản Cerno: ${missing.join(", ")}`);
    target_users = found.map((f) => f.id);
  }

  const values = { ...row, target_users };
  const { data, error } = id
    ? await db.from("announcements").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id.data).is("revoked_at", null).select("id").maybeSingle()
    : await db.from("announcements").insert({ ...values, created_by: g.admin.userId }).select("id").maybeSingle();
  if (error) return bad("Không lưu được. Kiểm tra migration 0053.", 500);
  if (!data) return bad("Tin không còn hoặc đã thu hồi.", 404);
  await audit(g.admin, id ? "announcement.edit" : "announcement.create", data.id as string, { title: row.title, audience: row.audience, publish_at: row.publish_at, expires_at: row.expires_at });
  return NextResponse.json({ ok: true });
}

/** Thu hồi: gỡ khỏi chuông của mọi người, giữ lại thống kê. */
export async function DELETE(request: Request) {
  const g = await adminApi(request, "notify.edit");
  if ("response" in g) return g.response;
  const id = Id.safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return bad("Tin không hợp lệ.");
  const { data, error } = await createAdminClient().from("announcements").update({ revoked_at: new Date().toISOString() }).eq("id", id.data).is("revoked_at", null).select("title").maybeSingle();
  if (error) return bad("Không thu hồi được.", 500);
  if (!data) return bad("Tin không còn hoặc đã thu hồi.", 404);
  await audit(g.admin, "announcement.revoke", id.data, { title: data.title });
  return NextResponse.json({ ok: true });
}
