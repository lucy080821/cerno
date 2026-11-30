import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { listActions } from "@/lib/server/profit-actions";
import { loadVerticalTodos } from "@/lib/server/vertical-todos";
import { isVerticalId } from "@/lib/verticals/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(60, 60_000);

/**
 * Việc cần làm của một subdomain không bán hàng (`?vertical=ad|social|digital`), tính từ các nguồn dữ liệu của workspace, kèm các việc
 * đã đánh dấu xong. Đánh dấu xong/bỏ đánh dấu dùng chung `/api/profit/actions` (bảng todo_actions).
 */
export async function GET(req: Request) {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Quá nhiều yêu cầu, thử lại sau ít giây." }, { status: 429 });
  const vertical = new URL(req.url).searchParams.get("vertical");
  if (!isVerticalId(vertical) || vertical === "ecom") return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  try {
    const [result, list] = await Promise.all([
      loadVerticalTodos(supabase, member.workspaceId, vertical),
      listActions(supabase, member.workspaceId).catch(() => ({ available: false, actions: [] })),
    ]);
    const prefix = `${vertical}:`;
    const actions = list.actions.filter((a) => a.kind === "vertical_todo" && a.todoKey?.startsWith(prefix));
    return NextResponse.json({ ...result, actions, editable: member.editable, available: list.available }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("[api/vertical/todos]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không tải được việc cần làm, thử lại sau." }, { status: 502 });
  }
}
