import { OAuthError, type AccountInfo, type Fetch, type OAuthProvider, type TokenSet } from "./types";

/**
 * TikTok Login Kit v2 + Content Posting API (đăng video lên TÀI KHOẢN TikTok của người dùng). KHÁC `tiktok_shop` (cửa hàng).
 * Access token sống ~24 giờ, refresh token dài hạn và có thể đổi mỗi lần làm mới (store.ts lưu token mới).
 * App chưa qua audit: mọi bài bị ép `SELF_ONLY` và tài khoản phải để riêng tư.
 * Cấu hình: TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET.
 */
// `video.list` (số liệu bài) thuộc Display API, app hiện chưa có sản phẩm này nên không xin; fetchStats tự bỏ qua khi bị từ chối.
export const TT_SCOPES = ["user.info.basic", "video.publish"];
const AUTH = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN = "https://open.tiktokapis.com/v2/oauth/token/";
const REVOKE = "https://open.tiktokapis.com/v2/oauth/revoke/";
const USER = "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url";

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  open_id?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

/** Hàm thuần: phản hồi token của TikTok → TokenSet. Lỗi `invalid_grant` (refresh token hết hạn/bị thu hồi) → revoked. */
export function parseTiktokToken(json: TokenResponse, ok: boolean, now: number, refreshing: boolean): TokenSet {
  if (!ok || !json.access_token) {
    if (refreshing && (json.error === "invalid_grant" || /expired|revoked|invalid.*refresh/i.test(json.error_description ?? "")))
      throw new OAuthError("Quyền truy cập TikTok đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.", "revoked", 401);
    throw new OAuthError("TikTok từ chối yêu cầu kết nối.", "failed", 502);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: now + (Number(json.expires_in) > 0 ? Number(json.expires_in) : 86400) * 1000,
    scopes: (json.scope ?? "").split(/[\s,]+/).filter(Boolean),
  };
}

async function tokenCall(body: Record<string, string>, env: Record<string, string | undefined>, f: Fetch, refreshing: boolean): Promise<TokenSet> {
  let res: Response;
  try {
    res = await f(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "cache-control": "no-cache" },
      body: new URLSearchParams({ client_key: env.TIKTOK_CLIENT_KEY ?? "", client_secret: env.TIKTOK_CLIENT_SECRET ?? "", ...body }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new OAuthError("Không kết nối được tới TikTok, thử lại sau.", "failed", 502);
  }
  return parseTiktokToken((await res.json().catch(() => ({}))) as TokenResponse, res.ok, Date.now(), refreshing);
}

export const tiktok: OAuthProvider = {
  id: "tiktok",
  label: "TikTok",
  scopes: TT_SCOPES,
  requiredScopes: ["user.info.basic", "video.publish"],
  configured: (env) => !!env.TIKTOK_CLIENT_KEY?.trim() && !!env.TIKTOK_CLIENT_SECRET?.trim(),
  authorizeUrl({ redirectUri, state, env }) {
    const q = new URLSearchParams({
      client_key: env.TIKTOK_CLIENT_KEY ?? "",
      scope: TT_SCOPES.join(","),
      response_type: "code",
      redirect_uri: redirectUri,
      state,
    });
    return `${AUTH}?${q}`;
  },
  exchange: ({ code, redirectUri, env, f = fetch }) => tokenCall({ code, grant_type: "authorization_code", redirect_uri: redirectUri }, env, f, false),
  refresh: ({ refreshToken, env, f = fetch }) => tokenCall({ refresh_token: refreshToken, grant_type: "refresh_token" }, env, f, true),
  async identify({ accessToken, f = fetch }): Promise<AccountInfo> {
    let res: Response;
    try {
      res = await f(USER, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    } catch {
      throw new OAuthError("Không kết nối được tới TikTok, thử lại sau.", "failed", 502);
    }
    const json = (await res.json().catch(() => null)) as { data?: { user?: { open_id?: string; display_name?: string } } } | null;
    const u = json?.data?.user;
    if (!res.ok || !u?.open_id) throw new OAuthError("Không đọc được thông tin tài khoản TikTok.", "no_account", 502);
    return { accountId: u.open_id, accountName: String(u.display_name || "TikTok").slice(0, 120) };
  },
  async revoke({ token, f = fetch }) {
    await f(REVOKE, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY ?? "", client_secret: process.env.TIKTOK_CLIENT_SECRET ?? "", token }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  },
};
