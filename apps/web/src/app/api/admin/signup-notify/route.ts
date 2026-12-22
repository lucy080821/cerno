import { NextResponse } from "next/server";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { loadConfig, saveConfig } from "@/lib/server/admin/data";
import { SIGNUP_NOTIFY_KEY, parseSignupEmails } from "@/lib/admin/signup-notify";
import { readJson } from "@/lib/server/read-body";

export const dynamic = "force-dynamic";

/** Đặt email nhận báo người dùng mới. Body: { emails: "a@x.vn, b@y.vn" | "" } (trống = tắt). */
export async function PUT(request: Request) {
  const g = await adminApi(request, "signup.edit");
  if ("response" in g) return g.response;
  const body = (await readJson(request)) as { emails?: unknown } | null;
  const parsed = parseSignupEmails(body?.emails);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const before = await loadConfig(SIGNUP_NOTIFY_KEY);
  if (!(await saveConfig(SIGNUP_NOTIFY_KEY, parsed.value))) return NextResponse.json({ error: "Không lưu được. Kiểm tra migration 0032 (app_config)." }, { status: 500 });
  await audit(g.admin, "signup_notify.set", SIGNUP_NOTIFY_KEY, { before, after: parsed.value });
  return NextResponse.json({ ok: true, value: parsed.value });
}
