import { NextResponse, type NextRequest } from "next/server";
import { publicOrigin } from "@/lib/auth/public-origin";
import { requireEditor } from "@/lib/orders/request";
import { getProvider } from "@/lib/oauth/registry";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { returnUrl, safeReturn, signState, stateSecret } from "@/lib/oauth/state";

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
  const state = signState({ provider: provider.id, userId: auth.user.id, returnTo }, secret);
  return NextResponse.redirect(provider.authorizeUrl({ redirectUri: `${origin}/api/oauth/${provider.id}/callback`, state, env: process.env }));
}
