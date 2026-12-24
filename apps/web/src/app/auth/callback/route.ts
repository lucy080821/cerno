import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveRefreshToken } from "@/lib/google/api";
import { SOURCE_COOKIE, cleanSource } from "@/lib/auth/source";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_NEXT, NEXT_COOKIE, safeNext } from "@/lib/auth/next";
import { publicOrigin } from "@/lib/auth/public-origin";
import { hostOnlyExpiry, sharedCookieOptions } from "@/lib/supabase/cookie-options";
import { configuredRootDomain } from "@/lib/verticals/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Google quay về đây với ?code=. Đổi lấy phiên, rồi lưu refresh token (mã hoá) để đồng bộ Sheets. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = publicOrigin(request);
  const code = searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/login?error=no_code`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) return NextResponse.redirect(`${origin}/login?error=exchange`);

  // Tài khoản vừa tạo: ghi nguồn truy cập để báo admin (lỗi thì bỏ qua, không chặn đăng nhập).
  const { user } = data.session;
  const source = cleanSource(request.cookies.get(SOURCE_COOKIE)?.value);
  if (source && !user.user_metadata?.signup_source && Date.now() - Date.parse(user.created_at) < 5 * 60_000) {
    try {
      const { error: e } = await createAdminClient().auth.admin.updateUserById(user.id, { user_metadata: { signup_source: source } });
      if (e) console.warn("[auth/callback] signup_source:", e.message);
    } catch (e) {
      console.warn("[auth/callback] signup_source:", e instanceof Error ? e.message : "error");
    }
  }

  // Google chỉ trả refresh token khi người dùng đồng ý (prompt=consent). Không có thì giữ token cũ.
  const refresh = data.session.provider_refresh_token;
  if (refresh) {
    try {
      await saveRefreshToken(data.session.user.id, refresh);
    } catch (e) {
      console.error("Không lưu được refresh token Google:", e instanceof Error ? e.message : e);
      return NextResponse.redirect(`${origin}/login?error=token_store`);
    }
  }
  // Quay lại trang người dùng định vào (link được mời), nếu hợp lệ; ngược lại về bảng chọn ứng dụng.
  const next = request.cookies.get(NEXT_COOKIE)?.value;
  const root = configuredRootDomain();
  const shared = sharedCookieOptions(request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  const res = NextResponse.redirect(next === ADMIN_NEXT && root ? `https://admin.${root}${ADMIN_NEXT}` : `${origin}${safeNext(next) ?? "/apps"}`);
  // Next chỉ giữ MỘT Set-Cookie cho mỗi tên, nên phải xoá đúng bản đã đặt: từ trang quản trị thì cookie có Domain, còn lại thì không.
  res.cookies.set(NEXT_COOKIE, "", { path: "/", expires: new Date(0), ...(next === ADMIN_NEXT ? shared : undefined) });
  // Cookie phiên nay dùng chung mọi subdomain: xoá bản cũ chỉ của host này (nếu có) để nó không che phiên mới.
  if (shared) {
    const old = request.cookies.getAll().map((c) => c.name).filter((n) => n.startsWith("sb-"));
    for (const c of hostOnlyExpiry(old)) res.headers.append("set-cookie", c);
  }
  return res;
}
