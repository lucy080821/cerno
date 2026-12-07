import { OAuthError, type Fetch, type OAuthProvider, type SubAccount, type TokenSet } from "./types";

/**
 * Facebook Login → Fanpage (đăng Reels). Chỉ đăng được lên Page, không lên trang cá nhân.
 * Luồng: mã → user token ngắn hạn → user token DÀI HẠN (~60 ngày) → `/me/accounts` lấy từng Page + Page token.
 * Page token lấy từ user token dài hạn không hết hạn, nên mỗi Page là MỘT kết nối với `access_token_enc` = Page token và
 * `refresh_token_enc` = JSON {u: user token, p: page id} để làm mới khi cần. Không có `revoke`: thu hồi quyền ở Facebook là thu hồi
 * cho MỌI Page, nên ngắt một Page không được động tới các Page khác.
 * Cấu hình: META_APP_ID, META_APP_SECRET, META_GRAPH_VERSION (mặc định v25.0), META_LOGIN_CONFIG_ID (tuỳ chọn: app kiểu
 * "Facebook Login for Business" xin quyền bằng Configuration ID thay cho `scope`).
 * Đăng Reels lên Page chỉ cần pages_manage_posts + pages_read_engagement + pages_show_list (KHÔNG xin publish_video: app use case
 * mới của Meta không có quyền này, xin quyền không tồn tại làm hộp đăng nhập báo "Invalid Scopes").
 */
export const FB_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"];
/** Page token không hết hạn: đặt hạn xa để không làm mới vô ích. */
const PAGE_TOKEN_TTL_MS = 3650 * 24 * 3600 * 1000;

export const graphVersion = (env: Record<string, string | undefined>) => (/^v\d+\.\d+$/.test(env.META_GRAPH_VERSION ?? "") ? env.META_GRAPH_VERSION! : "v25.0");
export const graphBase = (env: Record<string, string | undefined>) => `https://graph.facebook.com/${graphVersion(env)}`;

interface FbPage {
  id?: string;
  name?: string;
  access_token?: string;
  tasks?: string[];
}

interface GraphError {
  error?: { message?: string; code?: number; error_subcode?: number; type?: string };
}

/** Lỗi Graph → OAuthError. Mã 190 = token hỏng/bị thu hồi. */
export function graphOAuthError(json: GraphError, status: number): OAuthError {
  const code = json.error?.code;
  if (code === 190 || code === 102) return new OAuthError("Quyền truy cập Facebook đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.", "revoked", 401);
  if (code === 10 || code === 200) return new OAuthError("Facebook chưa cấp đủ quyền cho Page.", "missing_scope", 403);
  return new OAuthError("Facebook từ chối yêu cầu kết nối.", "failed", status >= 500 ? 502 : 400);
}

async function graphGet<T>(url: string, f: Fetch): Promise<T> {
  let res: Response;
  try {
    res = await f(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch {
    throw new OAuthError("Không kết nối được tới Facebook, thử lại sau.", "failed", 502);
  }
  const json = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || json.error) throw graphOAuthError(json, res.status);
  return json;
}

export const encodeFbRefresh = (userToken: string, pageId?: string) => JSON.stringify(pageId ? { u: userToken, p: pageId } : { u: userToken });
export function decodeFbRefresh(v: string): { u: string; p?: string } {
  try {
    const o = JSON.parse(v) as { u?: unknown; p?: unknown };
    if (typeof o.u === "string") return { u: o.u, p: typeof o.p === "string" ? o.p : undefined };
  } catch {
    /* không phải JSON */
  }
  return { u: v };
}

export const facebookPages: OAuthProvider = {
  id: "facebook_pages",
  label: "Facebook Page",
  scopes: FB_SCOPES,
  requiredScopes: ["pages_show_list", "pages_manage_posts"],
  configured: (env) => !!env.META_APP_ID?.trim() && !!env.META_APP_SECRET?.trim(),
  authorizeUrl({ redirectUri, state, env }) {
    const q = new URLSearchParams({
      client_id: env.META_APP_ID ?? "",
      redirect_uri: redirectUri,
      state,
      response_type: "code",
    });
    const configId = env.META_LOGIN_CONFIG_ID?.trim();
    if (configId && /^\d+$/.test(configId)) {
      q.set("config_id", configId);
      q.set("override_default_response_type", "true");
    } else q.set("scope", FB_SCOPES.join(","));
    return `https://www.facebook.com/${graphVersion(env)}/dialog/oauth?${q}`;
  },
  async exchange({ code, redirectUri, env, f = fetch }): Promise<TokenSet> {
    const base = graphBase(env);
    const app = { client_id: env.META_APP_ID ?? "", client_secret: env.META_APP_SECRET ?? "" };
    const short = await graphGet<{ access_token?: string }>(`${base}/oauth/access_token?${new URLSearchParams({ ...app, redirect_uri: redirectUri, code })}`, f);
    if (!short.access_token) throw new OAuthError("Facebook không trả token.", "failed", 502);
    const long = await graphGet<{ access_token?: string; expires_in?: number }>(
      `${base}/oauth/access_token?${new URLSearchParams({ ...app, grant_type: "fb_exchange_token", fb_exchange_token: short.access_token })}`,
      f,
    );
    const userToken = long.access_token ?? short.access_token;
    const perms = await graphGet<{ data?: { permission?: string; status?: string }[] }>(`${base}/me/permissions?access_token=${encodeURIComponent(userToken)}`, f);
    return {
      accessToken: userToken,
      refreshToken: encodeFbRefresh(userToken),
      expiresAt: Date.now() + (Number(long.expires_in) > 0 ? Number(long.expires_in) : 60 * 86400) * 1000,
      scopes: (perms.data ?? []).filter((p) => p.status === "granted" && p.permission).map((p) => p.permission!),
    };
  },
  async listAccounts({ tokens, env, f = fetch }): Promise<SubAccount[]> {
    const base = graphBase(env);
    const user = encodeURIComponent(tokens.accessToken);
    const json = await graphGet<{ data?: FbPage[] }>(`${base}/me/accounts?fields=id,name,access_token,tasks&limit=100&access_token=${user}`, f);
    let pages = json.data ?? [];
    // App kiểu Business (Facebook Login for Business): Page thuộc Business portfolio thường KHÔNG có trong /me/accounts.
    // Page người dùng đã tick nằm trong granular_scopes của token (debug_token) → đọc từng Page để lấy Page token.
    if (pages.length === 0) {
      const appToken = encodeURIComponent(`${env.META_APP_ID ?? ""}|${env.META_APP_SECRET ?? ""}`);
      const dbg = await graphGet<{ data?: { granular_scopes?: { scope?: string; target_ids?: string[] }[] } }>(
        `${base}/debug_token?input_token=${user}&access_token=${appToken}`,
        f,
      ).catch(() => ({ data: undefined }));
      const ids = new Set<string>();
      for (const g of dbg.data?.granular_scopes ?? []) {
        if (g.scope === "pages_manage_posts" || g.scope === "pages_show_list") for (const id of g.target_ids ?? []) if (/^\d+$/.test(id)) ids.add(id);
      }
      pages = [];
      for (const id of [...ids].slice(0, 50)) {
        const p = await graphGet<FbPage>(`${base}/${id}?fields=id,name,access_token,tasks&access_token=${user}`, f).catch(() => null);
        if (p) pages.push(p);
      }
    }
    return pages
      .filter((p) => p.id && p.access_token && (!p.tasks || p.tasks.includes("CREATE_CONTENT") || p.tasks.includes("MANAGE")))
      .map((p) => ({
        accountId: p.id!,
        accountName: String(p.name ?? "Facebook Page").slice(0, 120),
        tokens: { accessToken: p.access_token!, refreshToken: encodeFbRefresh(tokens.accessToken, p.id!), expiresAt: Date.now() + PAGE_TOKEN_TTL_MS, scopes: tokens.scopes },
      }));
  },
  async refresh({ refreshToken, env, f = fetch }): Promise<TokenSet> {
    const { u, p } = decodeFbRefresh(refreshToken);
    if (!p) {
      // User token (chưa gắn Page): kiểm còn sống thì trả lại chính nó.
      await graphGet(`${graphBase(env)}/me?fields=id&access_token=${encodeURIComponent(u)}`, f);
      return { accessToken: u, expiresAt: Date.now() + 86400_000, scopes: [] };
    }
    const json = await graphGet<{ access_token?: string }>(`${graphBase(env)}/${encodeURIComponent(p)}?fields=access_token&access_token=${encodeURIComponent(u)}`, f);
    if (!json.access_token) throw new OAuthError("Không còn quyền đăng lên Page này. Hãy kết nối lại.", "revoked", 401);
    return { accessToken: json.access_token, expiresAt: Date.now() + PAGE_TOKEN_TTL_MS, scopes: [] };
  },
};
