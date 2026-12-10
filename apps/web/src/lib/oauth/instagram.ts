import { OAuthError, type AccountInfo, type Fetch, type OAuthProvider, type TokenSet } from "./types";

/**
 * Instagram API with Instagram Login (Business Login for Instagram): đăng Reels và ảnh lên tài khoản Instagram CHUYÊN NGHIỆP
 * (Doanh nghiệp hoặc Nhà sáng tạo nội dung). KHÔNG cần Fanpage Facebook liên kết. Tài khoản cá nhân thì Instagram từ chối.
 * Luồng: mã → token ngắn hạn (1 giờ, POST api.instagram.com/oauth/access_token) → token DÀI HẠN 60 ngày (`ig_exchange_token`).
 * Token dài hạn làm mới được (`ig_refresh_token`, token phải ≥ 24 giờ tuổi và còn hạn) nên ta lưu chính nó ở chỗ refresh token
 * và đặt hạn access ngắn (`REFRESH_EVERY_MS`) để lần dùng kế tiếp tự gia hạn thêm 60 ngày. Không đăng bài nào trong 60 ngày thì
 * token chết, phải kết nối lại.
 * Cấu hình (app Meta, sản phẩm "Instagram" → "API setup with Instagram business login"): INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET
 * (là "Instagram app ID/secret", KHÁC META_APP_ID). Redirect URL: https://<tên miền chính>/api/oauth/instagram/callback
 * CHƯA thử với app Meta thật, chỉ test với phản hồi giả.
 */
export const IG_SCOPES = ["instagram_business_basic", "instagram_business_content_publish"];
const AUTH = "https://www.instagram.com/oauth/authorize";
const SHORT_TOKEN = "https://api.instagram.com/oauth/access_token";
const GRAPH = "https://graph.instagram.com";
/** Làm mới token dài hạn sau mỗi 7 ngày dùng (Instagram chỉ cho làm mới token ≥ 24 giờ tuổi). */
export const REFRESH_EVERY_MS = 7 * 86400_000;
const DEFAULT_TTL_S = 60 * 86400;

export const igVersion = (env: Record<string, string | undefined>) => (/^v\d+\.\d+$/.test(env.INSTAGRAM_GRAPH_VERSION ?? env.META_GRAPH_VERSION ?? "") ? (env.INSTAGRAM_GRAPH_VERSION ?? env.META_GRAPH_VERSION)! : "v25.0");
export const igBase = (env: Record<string, string | undefined>) => `${GRAPH}/${igVersion(env)}`;

interface IgError {
  error?: { message?: string; code?: number; error_subcode?: number; type?: string } | string;
  error_type?: string;
  error_message?: string;
  code?: number;
}

export const REVOKED_MESSAGE = "Quyền đăng lên Instagram đã hết hạn hoặc bị thu hồi. Hãy kết nối lại Instagram.";

/** Lỗi phản hồi token → OAuthError (hàm thuần). Lúc làm mới, mã 190/400 nghĩa là token đã chết. */
export function igTokenError(json: IgError | null, status: number, refreshing: boolean): OAuthError {
  const err = typeof json?.error === "object" ? json.error : null;
  const code = err?.code ?? json?.code;
  const msg = err?.message ?? json?.error_message ?? (typeof json?.error === "string" ? json.error : "");
  if (refreshing && (code === 190 || status === 400 || status === 401)) return new OAuthError(REVOKED_MESSAGE, "revoked", 401);
  if (/denied|cancel/i.test(String(msg))) return new OAuthError("Bạn đã từ chối cấp quyền.", "denied");
  const e = new OAuthError("Instagram từ chối yêu cầu kết nối.", "failed", status >= 500 ? 502 : 400);
  e.detail = `${code ?? ""} ${String(msg).slice(0, 160)}`;
  return e;
}

/** Phản hồi token dài hạn → TokenSet (hàm thuần): refresh token = chính token dài hạn, hạn access tối đa 7 ngày. */
export function igTokenSet(json: { access_token?: string; expires_in?: number; permissions?: string[] | string }, now: number, scopes?: string[]): TokenSet {
  const ttl = (Number(json.expires_in) > 0 ? Number(json.expires_in) : DEFAULT_TTL_S) * 1000;
  const perms = Array.isArray(json.permissions) ? json.permissions : typeof json.permissions === "string" ? json.permissions.split(/[\s,]+/) : null;
  return {
    accessToken: json.access_token!,
    refreshToken: json.access_token!,
    expiresAt: now + Math.min(ttl, REFRESH_EVERY_MS),
    scopes: (perms ?? scopes ?? []).filter(Boolean),
  };
}

async function call<T>(url: string, init: RequestInit, f: Fetch, refreshing: boolean): Promise<T> {
  let res: Response;
  try {
    res = await f(url, { ...init, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch {
    throw new OAuthError("Không kết nối được tới Instagram, thử lại sau.", "failed", 502);
  }
  const json = (await res.json().catch(() => null)) as (T & IgError) | null;
  if (!res.ok || !json || json.error || json.error_type) throw igTokenError(json, res.status, refreshing);
  return json;
}

export const instagram: OAuthProvider = {
  id: "instagram",
  label: "Instagram",
  scopes: IG_SCOPES,
  requiredScopes: ["instagram_business_content_publish"],
  configured: (env) => !!env.INSTAGRAM_APP_ID?.trim() && !!env.INSTAGRAM_APP_SECRET?.trim(),
  authorizeUrl({ redirectUri, state, env }) {
    const q = new URLSearchParams({
      client_id: env.INSTAGRAM_APP_ID ?? "",
      redirect_uri: redirectUri,
      response_type: "code",
      scope: IG_SCOPES.join(","),
      state,
      // Luôn hỏi lại để người dùng chọn đúng tài khoản Instagram khi máy đang đăng nhập tài khoản khác.
      force_reauth: "true",
    });
    return `${AUTH}?${q}`;
  },
  async exchange({ code, redirectUri, env, f = fetch }): Promise<TokenSet> {
    const short = await call<{ access_token?: string; user_id?: number | string; permissions?: string[] | string }>(
      SHORT_TOKEN,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        // Instagram có thể gắn "#_" vào cuối mã trên URL: bỏ đi.
        body: new URLSearchParams({ client_id: env.INSTAGRAM_APP_ID ?? "", client_secret: env.INSTAGRAM_APP_SECRET ?? "", grant_type: "authorization_code", redirect_uri: redirectUri, code: code.replace(/#_$/, "") }),
      },
      f,
      false,
    );
    if (!short.access_token) throw new OAuthError("Instagram không trả token.", "failed", 502);
    const perms = Array.isArray(short.permissions) ? short.permissions : typeof short.permissions === "string" ? short.permissions.split(/[\s,]+/) : IG_SCOPES;
    const long = await call<{ access_token?: string; expires_in?: number }>(
      `${GRAPH}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: env.INSTAGRAM_APP_SECRET ?? "", access_token: short.access_token })}`,
      {},
      f,
      false,
    );
    if (!long.access_token) throw new OAuthError("Instagram không trả token dài hạn.", "failed", 502);
    return igTokenSet(long, Date.now(), perms.filter(Boolean));
  },
  async refresh({ refreshToken, f = fetch }): Promise<TokenSet> {
    const json = await call<{ access_token?: string; expires_in?: number }>(
      `${GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: refreshToken })}`,
      {},
      f,
      true,
    );
    if (!json.access_token) throw new OAuthError(REVOKED_MESSAGE, "revoked", 401);
    return igTokenSet(json, Date.now());
  },
  async identify({ accessToken, f = fetch }): Promise<AccountInfo> {
    const me = await call<{ user_id?: string | number; id?: string | number; username?: string; name?: string; account_type?: string }>(
      `${GRAPH}/me?fields=user_id,username,name,account_type&access_token=${encodeURIComponent(accessToken)}`,
      {},
      f,
      false,
    );
    // `user_id` là mã tài khoản Instagram chuyên nghiệp dùng để đăng bài (khác `id` theo app).
    const id = String(me.user_id ?? me.id ?? "");
    if (!/^\d{1,40}$/.test(id)) throw new OAuthError("Không đọc được thông tin tài khoản Instagram.", "no_account", 502);
    const name = me.username ? `@${me.username}` : me.name || "Instagram";
    return { accountId: id, accountName: name.slice(0, 120) };
  },
};
