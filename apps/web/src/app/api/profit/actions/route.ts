import { NextResponse } from "next/server";
import { z } from "@dashboard/schema";
import { sameOrigin } from "@/lib/account-utils";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { ActionInput } from "@/lib/profit/actions";
import { ActionError, createAction, deleteAction, listActions, measureDueActions } from "@/lib/server/profit-actions";
import { readText } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const readLimited = createRateLimiter(120, 60_000);
const writeLimited = createRateLimiter(30, 60_000);
const NO_STORE = { "cache-control": "private, no-store" };

/** Danh sách việc đã làm của workspace. Trước khi trả, đo các việc đã đến hạn (làm hết sức, lỗi không chặn việc xem). */
export async function GET() {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (readLimited(auth.user.id)) return NextResponse.json({ error: "Quá nhiều yêu cầu, thử lại sau ít giây." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  try {
    const first = await listActions(supabase, member.workspaceId);
    if (!first.available) return NextResponse.json({ available: false, editable: member.editable, actions: [] }, { headers: NO_STORE });
    let list = first;
    const anyDue = first.actions.some((a) => a.measureDays !== null && a.result === null);
    if (anyDue) {
      try {
        const r = await measureDueActions(createAdminClient(), { workspaceId: member.workspaceId });
        if (r.measured > 0) list = await listActions(supabase, member.workspaceId);
      } catch (e) {
        console.error("[api/profit/actions] đo", e instanceof Error ? e.message : e);
      }
    }
    return NextResponse.json({ available: true, editable: member.editable, actions: list.actions }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/profit/actions]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không tải được việc đã làm, thử lại sau." }, { status: 502 });
  }
}

/** Ghi một việc đã làm (đánh dấu xong một việc gợi ý, hoặc theo dõi một thay đổi đã thử). Chỉ owner/editor. */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (writeLimited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít giây." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  if (!member.editable) return NextResponse.json({ error: "Bạn không có quyền sửa dữ liệu của workspace này." }, { status: 403 });
  const text = await readText(req, 20_000);
  if (text === null) return NextResponse.json({ error: "Yêu cầu quá lớn" }, { status: 413 });
  let parsed;
  try {
    parsed = ActionInput.safeParse(JSON.parse(text));
  } catch {
    return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: "Thông tin việc đã làm không hợp lệ" }, { status: 400 });
  try {
    const action = await createAction({ user: supabase, workspaceId: member.workspaceId, userId: auth.user.id, input: parsed.data });
    return NextResponse.json({ action }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[api/profit/actions] tạo", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không lưu được, thử lại sau." }, { status: 502 });
  }
}

/** Bỏ một việc đã làm (`?id=`): việc gợi ý quay lại danh sách cần làm. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (writeLimited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít giây." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  if (!member.editable) return NextResponse.json({ error: "Bạn không có quyền sửa dữ liệu của workspace này." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  try {
    await deleteAction(supabase, member.workspaceId, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ActionError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[api/profit/actions] xoá", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không xoá được, thử lại sau." }, { status: 502 });
  }
}
