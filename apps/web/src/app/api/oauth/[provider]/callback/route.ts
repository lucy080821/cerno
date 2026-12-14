import { NextResponse, type NextRequest } from "next/server";
import { publicOrigin } from "@/lib/auth/public-origin";
import { requireEditor } from "@/lib/orders/request";
import { getProvider } from "@/lib/oauth/registry";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { returnUrl, stateSecret, verifyState } from "@/lib/oauth/state";
import { savePending } from "@/lib/oauth/pending";
import { saveConnection } from "@/lib/oauth/store";
import { canSync, syncConnection } from "@/lib/oauth/sync";
import { OAuthError } from "@/lib/oauth/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { inWorkspaceQueue } from "@/lib/server/workspace-queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Nhà cung cấp quay về đây với ?code=&state=. Kiểm state, đổi mã lấy token, lưu mã hoá, rồi quay lại trang người dùng đang dùng. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await params;
  // Khoá META_*/TIKTOK_* có thể nằm trong bảng app_config (Hostinger giữ biến môi trường cũ).
  await ensureRuntimeConfig();
  const origin = publicOrigin(request);
  const provider = getProvider(id);
  if (!provider) return NextResponse.json({ error: "Nhà cung cấp không được hỗ trợ" }, { status: 404 });
  const fail = (code: string, to = "/sources") => NextResponse.redirect(returnUrl(origin, `${to}?oauth_error=${code}`));

  const q = request.nextUrl.searchParams;
  let state;
  try {
    state = verifyState(q.get("state"), stateSecret(process.env));
  } catch {
    return fail("not_configured");
  }
  if (!state || state.p !== provider.id) return fail("state");
  if (q.get("error")) return fail(q.get("error") === "access_denied" ? "denied" : "failed", state.r);
  const code = q.get("code");
  if (!code || code.length > 2000) return fail("failed", state.r);

  const auth = await requireEditor();
  // `state` buộc với người bắt đầu: người khác mở link callback (hoặc phiên đã đổi) thì từ chối.
  if (!auth.ok || auth.user.id !== state.u) return fail("session", state.r);

  try {
    const redirectUri = `${origin}/api/oauth/${provider.id}/callback`;
    const tokens = await provider.exchange({ code, redirectUri, env: process.env });
    // Người dùng có thể bỏ tích một số quyền trên màn hình đồng ý: thiếu quyền bắt buộc thì không lưu kết nối hỏng.
    if (!provider.requiredScopes.every((s) => tokens.scopes.includes(s))) throw new OAuthError("Thiếu quyền bắt buộc.", "missing_scope");
    const admin = createAdminClient();
    // Một lần đăng nhập cho nhiều tài khoản (Facebook: nhiều Fanpage): lưu tạm để người dùng tick chọn, chưa tạo kết nối.
    if (provider.listAccounts) {
      const accounts = await provider.listAccounts({ tokens, env: process.env });
      if (accounts.length === 0) throw new OAuthError("Không có tài khoản nào để kết nối.", "no_account");
      const pendingId = await savePending(admin, { workspaceId: auth.workspaceId, userId: auth.user.id, provider: provider.id, accounts, channelId: state.c });
      return NextResponse.redirect(returnUrl(origin, `${state.r}?oauth_pick=${pendingId}`));
    }
    // Nhà cung cấp trả sẵn tài khoản cùng token (TikTok Shop) thì dùng luôn, không thì hỏi thêm (Google/YouTube).
    const account = tokens.account ?? (provider.identify ? await provider.identify({ accessToken: tokens.accessToken }) : null);
    if (!account) throw new OAuthError("Không nhận diện được tài khoản.", "no_account");
    const connectionId = await saveConnection(admin, { workspaceId: auth.workspaceId, userId: auth.user.id, provider: provider.id, account, tokens, channelId: state.c });
    // Đồng bộ lần đầu ngay để người dùng thấy dữ liệu; lỗi ở đây không làm mất kết nối (cron sẽ thử lại, lỗi hiện ở trang Nguồn dữ liệu).
    let synced = true;
    try {
      if (canSync(provider.id)) await inWorkspaceQueue(auth.workspaceId, () => syncConnection(admin, provider.id, connectionId));
    } catch (e) {
      synced = false;
      console.error("[oauth/callback] sync", e instanceof Error ? e.message : e);
    }
    return NextResponse.redirect(returnUrl(origin, `${state.r}?connected=${provider.id}${synced ? "" : "&sync=failed"}`));
  } catch (e) {
    if (e instanceof OAuthError) return fail(e.code, state.r);
    console.error("[oauth/callback]", e instanceof Error ? e.message : e);
    return fail("failed", state.r);
  }
}
