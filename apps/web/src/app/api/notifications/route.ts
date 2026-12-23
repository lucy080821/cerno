import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/account-utils";
import { loadNotifications } from "@/lib/server/notifications";
import { workspaceOf } from "@/lib/server/profit";
import { readJson } from "@/lib/server/read-body";
import { requireUser } from "@/lib/server/session-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function mine() {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth;
  const admin = createAdminClient();
  return { admin, userId: auth.user.id, items: await loadNotifications(admin, auth.user.id, await workspaceOf(supabase, auth.user.id)) };
}

/** Danh sách thông báo ở chuông. */
export async function GET() {
  const m = await mine();
  return "response" in m ? m.response : NextResponse.json({ items: m.items });
}

const Body = z.object({ keys: z.array(z.string().max(160)).min(1).max(100), clicked: z.boolean().optional() });

/** Đánh dấu đã đọc, hoặc đã bấm nút (`clicked`). Chỉ nhận khoá đang có trong chuông của chính người gọi, nên không làm sai thống kê được. */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const body = Body.safeParse(await readJson(req));
  if (!body.success) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  const m = await mine();
  if ("response" in m) return m.response;
  const rows = m.items.filter((i) => body.data.keys.includes(i.key)).map((i) => ({ user_id: m.userId, key: i.key, ...(body.data.clicked ? { clicked_at: new Date().toISOString() } : {}) }));
  if (rows.length) {
    const { error } = await m.admin.from("notification_reads").upsert(rows, { onConflict: "user_id,key", ignoreDuplicates: !body.data.clicked });
    if (error) return NextResponse.json({ error: "Không lưu được." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
