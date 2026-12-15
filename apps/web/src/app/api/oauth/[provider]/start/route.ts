import { NextResponse, type NextRequest } from "next/server";
import { publicOrigin } from "@/lib/auth/public-origin";
import { requireEditor } from "@/lib/orders/request";
import { getProvider } from "@/lib/oauth/registry";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { returnUrl, safeReturn, signState, stateSecret } from "@/lib/oauth/state";
import { isChannelProvider, platformViolation } from "@/lib/plan";
import { planForWorkspace } from "@/lib/server/plan";
import { channelBelongs, createChannel, firstChannelWithoutProvider, listChannels } from "@/lib/server/publish/channels";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Bắt đầu kết nối một tài khoản ngoài (YouTube Analytics...). Người dùng bấm nút → đi tới đây → chuyển sang trang cấp quyền của nhà cung cấp.
 * `redirect_uri` luôn ở tên miền chính (một địa chỉ duy nhất phải khai báo bên nhà cung cấp); phiên đăng nhập dùng chung mọi subdomain.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await params;
  // Khoá META_*/TIKTOK_* có thể nằm trong bảng app_config (Hostinger giữ biến môi trường cũ).
  await ensureRuntimeConfig();
  const origin = publicOrigin(request);
  const provider = getProvider(id);
  if (!provider) return NextResponse.json({ error: "Nhà cung cấp không được hỗ trợ" }, { status: 404 });
  const auth = await requireEditor();
  if (!auth.ok) return auth.response.status === 401 ? NextResponse.redirect(`${origin}/login`) : auth.response;
  const returnTo = safeReturn(request.nextUrl.searchParams.get("return"));
  if (!provider.configured(process.env)) return NextResponse.redirect(returnUrl(origin, `${returnTo}?oauth_error=not_configured`));
  let secret: Buffer;
  try {
    secret = stateSecret(process.env);
  } catch {
    return NextResponse.redirect(returnUrl(origin, `${returnTo}?oauth_error=not_configured`));
  }
  // Nền tảng đăng bài: tài khoản thuộc về một KÊNH (nhóm tài khoản của một thương hiệu). `?channel=<id>` chọn kênh; không chọn thì lấy kênh đầu tiên
  // chưa có tài khoản của nền tảng này, không có thì mở kênh mới (nếu gói còn chỗ). Chưa chạy migration 0042 thì bỏ qua việc phân kênh.
  let channelId: string | undefined;
  if (platformViolation(await planForWorkspace(auth.workspaceId), provider.id)) return NextResponse.redirect(returnUrl(origin, `${returnTo}?oauth_error=plan_limit`));
  if (isChannelProvider(provider.id)) {
    const admin = createAdminClient();
    const wanted = request.nextUrl.searchParams.get("channel");
    if (wanted) {
      const ok = await channelBelongs(admin, auth.workspaceId, wanted);
      if (ok === false) return NextResponse.redirect(returnUrl(origin, `${returnTo}?oauth_error=failed`));
      if (ok) channelId = wanted;
    } else if ((await listChannels(admin, auth.workspaceId)) !== null) {
      channelId = (await firstChannelWithoutProvider(admin, auth.workspaceId, provider.id)) ?? undefined;
      if (!channelId) {
        const made = await createChannel(admin, auth.workspaceId, "");
        if ("violation" in made) return NextResponse.redirect(returnUrl(origin, `${returnTo}?oauth_error=plan_limit`));
        if ("channel" in made) channelId = made.channel.id;
      }
    }
  }
  const state = signState({ provider: provider.id, userId: auth.user.id, returnTo, channelId }, secret);
  return NextResponse.redirect(provider.authorizeUrl({ redirectUri: `${origin}/api/oauth/${provider.id}/callback`, state, env: process.env }));
}
