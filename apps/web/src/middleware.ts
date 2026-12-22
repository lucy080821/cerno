import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { frameAncestors } from "@/lib/embed/domains";
import { TOKEN_RE } from "@/lib/embed/token";
import { safeNext } from "@/lib/auth/next";
import { currentOrigin, publicOrigin } from "@/lib/auth/public-origin";
import { isAdminHost } from "@/lib/admin/host";
import { hostOnlyExpiry, sharedCookieOptions } from "@/lib/supabase/cookie-options";
import { MEDIA_APP, MEDIA_ENTRY, MEDIA_PATHS, PUBLISH_ONLY_PATHS, appVertical, configuredRootDomain, isPublishOnly, verticalById, verticalFromHost } from "@/lib/verticals/registry";

/**
 * Làm mới phiên Supabase ở mỗi request và chặn trang cần đăng nhập.
 * Cả /dashboards và /editor đều yêu cầu đăng nhập. Người đã đăng nhập vào / hoặc /login thì chuyển tới /apps (bảng chọn ứng dụng),
 * hoặc tới trang đầu của vertical nếu đang ở subdomain của nó (ecom.cerno.cloud → /overview).
 * Subdomain vertical được nhận ra từ host (lib/verticals/registry.ts) và truyền cho trang qua header `x-vertical`.
 */
const PROTECTED = ["/apps", "/dashboards", "/editor", "/account", "/d", "/orders", "/products", "/profit", "/returns", "/todos", "/overview", "/sources", "/costs", "/ai", "/alerts", "/reports", "/templates", "/sharing", "/insights", "/publish", "/edit", "/settings"];
const isProtected = (path: string) => PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Trang nhúng /embed/<mã>: đặt CSP `frame-ancestors` theo danh sách tên miền của dashboard đó, nên chỉ website
 * khách khai báo mới nhúng được (trình duyệt chặn các trang khác). Lỗi hoặc không có mã thì "không ai nhúng được".
 * Hỏi DB bằng khoá anon qua hàm embed_domains_for (chỉ trả danh sách tên miền của đúng một mã).
 */
async function embedResponse(request: NextRequest, url: string | undefined, anon: string | undefined) {
  const token = request.nextUrl.pathname.split("/")[2] ?? "";
  let domains: string[] = [];
  if (url && anon && TOKEN_RE.test(token)) {
    try {
      const res = await fetch(`${url}/rest/v1/rpc/embed_domains_for`, {
        method: "POST",
        headers: { apikey: anon, authorization: `Bearer ${anon}`, "content-type": "application/json" },
        body: JSON.stringify({ p_token: token }),
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const json: unknown = await res.json();
        if (Array.isArray(json)) domains = json.filter((x): x is string => typeof x === "string");
      }
    } catch {
      /* lỗi mạng: giữ danh sách rỗng, tức không cho ai nhúng */
    }
  }
  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", frameAncestors(domains));
  // Mã nằm trong URL: không để lọt sang bên thứ ba qua header Referer (ví dụ ảnh người dùng chèn từ website khác).
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

const isAdminPath = (p: string) => p === "/admin" || p.startsWith("/admin/") || p === "/api/admin" || p.startsWith("/api/admin/");

/**
 * Trang quản trị chỉ tồn tại ở host `admin.<tên miền gốc>`: `/admin` và `/api/admin` ở host khác trả 404 như không có.
 * Ở host admin, "/" là trang tổng quan; mọi phản hồi không được lưu bộ nhớ đệm và không cho công cụ tìm kiếm lập chỉ mục.
 */
export async function middleware(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host");
  const onAdminHost = isAdminHost(host, configuredRootDomain());
  const path = request.nextUrl.pathname;
  if (isAdminPath(path) && !onAdminHost) return new NextResponse("Not found", { status: 404 });
  // "/" của host admin chuyển hẳn sang /admin (không rewrite): trang chủ tĩnh "/" bị CDN giữ s-maxage 1 năm theo từng host nên rewrite có thể không chạy.
  if (onAdminHost && path === "/") {
    // Giữ nguyên host admin (currentOrigin/publicOrigin trỏ về host gốc nên không dùng được ở đây).
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || (/^admin\.localhost/i.test(host ?? "") ? "http" : "https");
    return NextResponse.redirect(`${proto}://${host}/admin`);
  }
  const res = await handle(request, onAdminHost);
  if (onAdminHost) {
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.headers.set("X-Frame-Options", "DENY");
    res.headers.set("Referrer-Policy", "no-referrer");
  }
  return res;
}

async function handle(request: NextRequest, onAdminHost: boolean) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (request.nextUrl.pathname.startsWith("/embed/")) return embedResponse(request, url, anon);

  // Vertical theo host. Luôn đặt lại header (kể cả xoá) để trình duyệt không giả mạo được `x-vertical`.
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host");
  const hostVertical = verticalFromHost(host, configuredRootDomain(), process.env.VERTICAL);
  // Chế độ app media (MEDIA_APP): mọi host chạy như subdomain social chỉ còn Đăng bài + Hỏi AI về media.
  const appV = appVertical(hostVertical);
  if (appV) request.headers.set("x-vertical", appV);
  else request.headers.delete("x-vertical");
  const pathNow = request.nextUrl.pathname;
  if (MEDIA_APP && isProtected(pathNow) && !MEDIA_PATHS.some((p) => pathNow === p || pathNow.startsWith(`${p}/`))) {
    return NextResponse.redirect(new URL(MEDIA_ENTRY, currentOrigin(request)));
  }
  // Từ đây `vertical` = subdomain thật của host (trang giới thiệu, đăng nhập...).
  const vertical = hostVertical;
  // Subdomain đang chỉ còn một tính năng (social: Đăng bài): mọi trang cần đăng nhập khác chuyển về trang đầu của nó, nên các trang đã ẩn
  // khỏi menu cũng không mở được bằng cách gõ đường dẫn. (Route /api không đi qua middleware; trang công khai /privacy... không đổi.)
  if (!MEDIA_APP && isPublishOnly(vertical) && isProtected(request.nextUrl.pathname) && !PUBLISH_ONLY_PATHS.some((p) => request.nextUrl.pathname === p || request.nextUrl.pathname.startsWith(`${p}/`))) {
    return NextResponse.redirect(new URL(verticalById(vertical!).entry, currentOrigin(request)));
  }
  const shared = sharedCookieOptions(host);
  // Vertical có trang giới thiệu riêng (ad./social./digital.): "/" của nó là trang đó cho người CHƯA đăng nhập. Người đã đăng nhập
  // được chuyển thẳng vào trang đầu của vertical (có thanh bên), xem bên dưới.
  const soon = vertical && verticalById(vertical).home === "landing" && request.nextUrl.pathname === "/";
  // Trang chủ "/" là trang tĩnh với `s-maxage` 1 năm: CDN của Hostinger giữ nó theo từng subdomain và KHÔNG tự xoá khi deploy, nên đổi trang
  // chủ xong người dùng vẫn thấy bản cũ. Header của trang tĩnh không ghi đè được, nên trên host vertical "/" chạy qua một route ĐỘNG:
  // trang riêng của vertical (`landing`) hoặc `/landing-dynamic` (cùng nội dung trang giới thiệu, dùng cho ecom).
  const next = () => {
    if (onAdminHost && request.nextUrl.pathname === "/") {
      const to = request.nextUrl.clone();
      to.pathname = "/admin";
      return NextResponse.rewrite(to, { request });
    }
    if (!vertical || request.nextUrl.pathname !== "/") return NextResponse.next({ request });
    const to = request.nextUrl.clone();
    to.pathname = soon && !MEDIA_APP ? `/vertical/${vertical}` : "/landing-dynamic";
    return NextResponse.rewrite(to, { request });
  };
  // Chưa cấu hình Supabase: trang chủ vẫn chạy, trang cần đăng nhập thì chuyển về /login báo thiếu cấu hình.
  if (!url || !anon) {
    if (isProtected(request.nextUrl.pathname)) {
      return NextResponse.redirect(new URL("/login?error=config", publicOrigin(request)));
    }
    return next();
  }

  let response = next();
  const supabase = createServerClient(url, anon, {
    cookieOptions: shared,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = next();
        for (const { name, value, options } of list) response.cookies.set(name, value, shared ? { ...options, ...shared } : options);
        // Cookie dùng chung thay cookie cũ chỉ của một host: xoá bản cũ, nếu không nó che mất phiên mới.
        if (shared) for (const c of hostOnlyExpiry(list.map((x) => x.name))) response.headers.append("set-cookie", c);
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  if (!user && isProtected(path)) {
    // Nhớ trang định vào (ví dụ link người được mời) để quay lại sau khi đăng nhập.
    const login = new URL("/login", publicOrigin(request));
    if (safeNext(path)) login.searchParams.set("next", path);
    return NextResponse.redirect(login);
  }
  // Đăng nhập luôn ở host gốc (một nơi duy nhất cho Google OAuth); cookie dùng chung nên quay lại subdomain vẫn đăng nhập.
  // Chỉ chuyển khi đích thật sự là host khác: nếu địa chỉ công khai chưa cấu hình mà trùng chính host này thì để trang đăng nhập hiện luôn, tránh vòng lặp.
  if (!user && vertical && path === "/login") {
    const root = new URL(`/login${request.nextUrl.search}`, publicOrigin(request));
    if (root.host.toLowerCase() !== (host ?? "").toLowerCase()) return NextResponse.redirect(root);
  }
  // Đã đăng nhập (phiên còn trong cookie): bỏ qua trang chủ và trang đăng nhập. Ở subdomain vertical thì vào thẳng trang đầu của nó
  // (ecom → /overview, ad/social/digital → /insights, đều có thanh bên); còn lại vào bảng chọn ứng dụng. (/apps không bị chuyển ngược
  // về đây nên không có vòng lặp.)
  if (user && !onAdminHost && (path === "/login" || path === "/")) {
    if (MEDIA_APP) return NextResponse.redirect(new URL(MEDIA_ENTRY, currentOrigin(request)));
    const v = vertical ? verticalById(vertical) : null;
    if (v && path === "/") return NextResponse.redirect(new URL(v.entry, currentOrigin(request)));
    return NextResponse.redirect(new URL("/apps", publicOrigin(request)));
  }
  return response;
}

export const config = {
  matcher: ["/", "/apps/:path*", "/dashboards/:path*", "/editor/:path*", "/account/:path*", "/d/:path*", "/orders/:path*", "/products/:path*", "/profit/:path*", "/returns/:path*", "/todos/:path*", "/overview/:path*", "/sources/:path*", "/costs/:path*", "/ai/:path*", "/alerts/:path*", "/reports/:path*", "/templates/:path*", "/sharing/:path*", "/insights/:path*", "/publish/:path*", "/edit/:path*", "/settings/:path*", "/login", "/embed/:path*", "/admin/:path*", "/api/admin/:path*"],
};
