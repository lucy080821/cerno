import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { requireEditor } from "@/lib/orders/request";
import { OAuthError } from "@/lib/oauth/types";
import { deleteConnection } from "@/lib/oauth/store";
import { canSync, syncConnection } from "@/lib/oauth/sync";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { inWorkspaceQueue } from "@/lib/server/workspace-queue";
import { UploadError } from "@/lib/uploads/file-source";
import { AnalyticsError } from "@/lib/youtube/analytics";
import { readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(10, 10 * 60 * 1000);
const UUID = /^[0-9a-f-]{36}$/i;

/** Danh sách tài khoản đã kết nối của workspace (qua RLS và chỉ các cột không bí mật). */
export async function GET() {
  const auth = await requireEditor();
  if (!auth.ok) return auth.response;
  const { data, error } = await auth.supabase
    .from("oauth_connections")
    .select("id, provider, account_id, account_name, status, last_error, last_synced_at")
    .eq("workspace_id", auth.workspaceId)
    .order("created_at");
  // Chưa chạy migration 0030: coi như chưa có kết nối nào.
  return NextResponse.json({ connections: error ? [] : (data ?? []), migrationNeeded: !!error });
}

/** Đồng bộ ngay một kết nối. Body JSON `{ id }`. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const auth = await requireEditor();
  if (!auth.ok) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít phút." }, { status: 429 });
  const body = (await readJson(request)) as { id?: unknown } | null;
  if (typeof body?.id !== "string" || !UUID.test(body.id)) return NextResponse.json({ error: "Thiếu mã kết nối" }, { status: 400 });
  // Đọc qua RLS: chỉ thấy kết nối của workspace mình.
  const { data: conn } = await auth.supabase.from("oauth_connections").select("id, provider").eq("id", body.id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!conn || !canSync(conn.provider as string)) return NextResponse.json({ error: "Không tìm thấy kết nối" }, { status: 404 });
  try {
    const r = await inWorkspaceQueue(auth.workspaceId, () => syncConnection(createAdminClient(), conn.provider as string, conn.id as string));
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof OAuthError || e instanceof AnalyticsError || e instanceof UploadError) return NextResponse.json({ error: e.message, ...(e instanceof OAuthError ? { code: e.code } : {}) }, { status: e.status });
    console.error("[api/oauth/connections sync]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không đồng bộ được." }, { status: 500 });
  }
}

/** Ngắt kết nối: thu hồi quyền ở nhà cung cấp và xóa token. Dữ liệu đã đồng bộ vào các nguồn được giữ (xóa nguồn riêng nếu muốn). `?id=`. */
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const auth = await requireEditor();
  if (!auth.ok) return auth.response;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Thiếu mã kết nối" }, { status: 400 });
  const ok = await deleteConnection(createAdminClient(), auth.workspaceId, id);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Không tìm thấy kết nối" }, { status: 404 });
}
