import { OAuthError, type AccountInfo, type Fetch, type OAuthProvider, type TokenSet } from "./types";

/**
 * Google + YouTube Analytics. Dùng cùng OAuth client với đăng nhập (GOOGLE_CLIENT_ID/SECRET) nhưng là luồng RIÊNG, xin quyền riêng
 * khi người dùng bấm "Kết nối YouTube Analytics", nên người chỉ dùng Google Sheets không bị hỏi quyền YouTube.
 * Cả hai quyền đều là quyền NHẠY CẢM: app phải được Google xác minh trước khi mở cho người ngoài danh sách test.
 */
export const YT_READONLY = "https://www.googleapis.com/auth/youtube.readonly";
export const YT_ANALYTICS = "https://www.googleapis.com/auth/yt-analytics.readonly";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

export async function tokenCall(body: Record<string, string>, env: Record<string, string | undefined>, f: Fetch, now: number): Promise<TokenSet> {
  let res: Response;
  try {
    res = await f(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID ?? "", client_secret: env.GOOGLE_CLIENT_SECRET ?? "", ...body }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new OAuthError("Không kết nối được tới Google, thử lại sau.", "failed", 502);
  }
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !json.access_token) {
    // invalid_grant = người dùng đã thu hồi quyền (hoặc token quá hạn ở chế độ Testing).
    if (json.error === "invalid_grant") throw new OAuthError("Quyền truy cập đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.", "revoked", 401);
    throw new OAuthError("Google từ chối yêu cầu kết nối.", "failed", 502);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: now + (Number(json.expires_in) > 0 ? Number(json.expires_in) : 3600) * 1000,
    scopes: (json.scope ?? "").split(/\s+/).filter(Boolean),
  };
}

export const googleYoutube: OAuthProvider = {
  id: "google_youtube",
  label: "YouTube Analytics",
  scopes: [YT_READONLY, YT_ANALYTICS],
  requiredScopes: [YT_READONLY, YT_ANALYTICS],
  configured: (env) => !!env.GOOGLE_CLIENT_ID?.trim() && !!env.GOOGLE_CLIENT_SECRET?.trim(),
  authorizeUrl({ redirectUri, state, env }) {
    const q = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      redirect_uri: redirectUri,
      response_type: "code",
      scope: [YT_READONLY, YT_ANALYTICS].join(" "),
      // offline + consent để chắc chắn có refresh token (đồng bộ chạy nền khi người dùng không có mặt).
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "false",
      state,
    });
    return `${AUTH}?${q}`;
  },
  exchange: ({ code, redirectUri, env, f = fetch }) => tokenCall({ code, redirect_uri: redirectUri, grant_type: "authorization_code" }, env, f, Date.now()),
  refresh: ({ refreshToken, env, f = fetch }) => tokenCall({ refresh_token: refreshToken, grant_type: "refresh_token" }, env, f, Date.now()),
  identify: ({ accessToken, f = fetch }) => identifyChannel(accessToken, f),
  revoke: ({ token, f = fetch }) => revokeGoogle(token, f),
};

/** Kênh YouTube của tài khoản Google vừa cấp quyền. */
export async function identifyChannel(accessToken: string, f: Fetch = fetch): Promise<AccountInfo> {
  let res: Response;
  try {
    res = await f("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new OAuthError("Không kết nối được tới YouTube, thử lại sau.", "failed", 502);
  }
  if (!res.ok) throw new OAuthError("Không đọc được thông tin kênh YouTube.", "failed", 502);
  const json = (await res.json().catch(() => null)) as { items?: { id?: string; snippet?: { title?: string } }[] } | null;
  const item = json?.items?.[0];
  if (!item?.id) throw new OAuthError("Tài khoản Google này chưa có kênh YouTube.", "no_account", 404);
  return { accountId: item.id, accountName: String(item.snippet?.title ?? "Kênh YouTube").slice(0, 120) };
}

export async function revokeGoogle(token: string, f: Fetch = fetch): Promise<void> {
  await f("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}
