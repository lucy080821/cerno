import { OAuthError, type AccountInfo, type Fetch, type OAuthProvider, type TokenSet } from "./types";

/**
 * LinkedIn: đăng bài lên TRANG CÁ NHÂN của người dùng (sản phẩm "Share on LinkedIn", quyền `w_member_social`, không cần LinkedIn duyệt)
 * + "Sign In with LinkedIn using OpenID Connect" (`openid profile`) để biết tên và mã thành viên (`sub` → `urn:li:person:<sub>`).
 * Access token sống 60 ngày. App thường KHÔNG có refresh token (chỉ đối tác được duyệt) nên `refreshless`: hết hạn thì phải kết nối lại.
 * Trang công ty (Company Page) cần Community Management API, chưa làm.
 * Cấu hình: LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET. Redirect URL khai báo ở LinkedIn Developer: https://<tên miền>/api/oauth/linkedin/callback
 */
export const LI_SCOPES = ["openid", "profile", "w_member_social"];
const AUTH = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN = "https://www.linkedin.com/oauth/v2/accessToken";
const REVOKE = "https://www.linkedin.com/oauth/v2/revoke";
const USERINFO = "https://api.linkedin.com/v2/userinfo";
/** Mặc định khi LinkedIn không ghi hạn: 60 ngày. */
const DEFAULT_TTL_S = 60 * 86400;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export const REVOKED_MESSAGE = "Quyền đăng bài LinkedIn đã hết hạn (LinkedIn chỉ cho 60 ngày). Hãy kết nối lại LinkedIn.";

/** Hàm thuần: phản hồi token → TokenSet. Lúc làm mới, mọi lỗi đều là hết quyền (không có refresh token thật thì LinkedIn luôn từ chối). */
export function parseLinkedinToken(json: TokenResponse, ok: boolean, now: number, refreshing: boolean): TokenSet {
  if (!ok || !json.access_token) {
    if (refreshing) throw new OAuthError(REVOKED_MESSAGE, "revoked", 401);
    if (json.error === "user_cancelled_authorize" || json.error === "user_cancelled_login") throw new OAuthError("Bạn đã từ chối cấp quyền.", "denied");
    throw new OAuthError("LinkedIn từ chối yêu cầu kết nối.", "failed", 502);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || undefined,
    expiresAt: now + (Number(json.expires_in) > 0 ? Number(json.expires_in) : DEFAULT_TTL_S) * 1000,
    scopes: (json.scope ?? "").split(/[\s,]+/).filter(Boolean),
  };
}

async function tokenCall(body: Record<string, string>, env: Record<string, string | undefined>, f: Fetch, refreshing: boolean): Promise<TokenSet> {
  let res: Response;
  try {
    res = await f(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env.LINKEDIN_CLIENT_ID ?? "", client_secret: env.LINKEDIN_CLIENT_SECRET ?? "", ...body }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new OAuthError("Không kết nối được tới LinkedIn, thử lại sau.", "failed", 502);
  }
  return parseLinkedinToken((await res.json().catch(() => ({}))) as TokenResponse, res.ok, Date.now(), refreshing);
}

export const linkedin: OAuthProvider = {
  id: "linkedin",
  label: "LinkedIn",
  scopes: LI_SCOPES,
  requiredScopes: ["w_member_social"],
  refreshless: true,
  configured: (env) => !!env.LINKEDIN_CLIENT_ID?.trim() && !!env.LINKEDIN_CLIENT_SECRET?.trim(),
  authorizeUrl({ redirectUri, state, env }) {
    const q = new URLSearchParams({ response_type: "code", client_id: env.LINKEDIN_CLIENT_ID ?? "", redirect_uri: redirectUri, state, scope: LI_SCOPES.join(" ") });
    return `${AUTH}?${q}`;
  },
  exchange: ({ code, redirectUri, env, f = fetch }) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri }, env, f, false),
  refresh: ({ refreshToken, env, f = fetch }) => tokenCall({ grant_type: "refresh_token", refresh_token: refreshToken }, env, f, true),
  async identify({ accessToken, f = fetch }): Promise<AccountInfo> {
    let res: Response;
    try {
      res = await f(USERINFO, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    } catch {
      throw new OAuthError("Không kết nối được tới LinkedIn, thử lại sau.", "failed", 502);
    }
    const u = (await res.json().catch(() => null)) as { sub?: string; name?: string; given_name?: string; family_name?: string } | null;
    if (!res.ok || !u?.sub || !/^[A-Za-z0-9_-]{1,100}$/.test(u.sub)) throw new OAuthError("Không đọc được thông tin tài khoản LinkedIn.", "no_account", 502);
    const name = u.name || [u.given_name, u.family_name].filter(Boolean).join(" ") || "LinkedIn";
    return { accountId: u.sub, accountName: name.slice(0, 120) };
  },
  async revoke({ token, f = fetch }) {
    await f(REVOKE, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: process.env.LINKEDIN_CLIENT_ID ?? "", client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? "", token }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  },
};
