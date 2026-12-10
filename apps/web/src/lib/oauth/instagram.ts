import { decodeFbRefresh, facebookPages, graphBase, graphVersion } from "./facebook";
import { OAuthError, type Fetch, type OAuthProvider, type SubAccount, type TokenSet } from "./types";

/**
 * Instagram API with FACEBOOK Login (Meta: "API setup with Facebook login"): đăng Reels và ảnh lên tài khoản Instagram
 * CHUYÊN NGHIỆP (Doanh nghiệp hoặc Nhà sáng tạo) ĐÃ LIÊN KẾT với một Fanpage. App Meta mới không còn dùng được
 * "API setup with Instagram login", nên Cerno đi qua Facebook Login như Fanpage.
 * Luồng: đăng nhập Facebook (dùng chung `facebookPages.exchange`: user token dài hạn) → lấy các Page người dùng quản lý
 * (dùng chung `facebookPages.listAccounts`) → với mỗi Page đọc `instagram_business_account` → mỗi tài khoản Instagram là MỘT
 * kết nối: `accountId` = mã tài khoản Instagram (dùng cho `/{ig-user-id}/media`), access token = Page token (không hết hạn),
 * refresh = JSON {u: user token, p: page id} nên làm mới y như Fanpage. Gọi API ở graph.facebook.com.
 * Cấu hình: META_APP_ID, META_APP_SECRET (như Fanpage), INSTAGRAM_LOGIN_CONFIG_ID (tuỳ chọn: Configuration ID của Facebook Login
 * for Business có đủ quyền dưới đây; KHÔNG dùng META_LOGIN_CONFIG_ID vì cấu hình của Fanpage thường thiếu quyền Instagram).
 * Redirect URL: https://<tên miền chính>/api/oauth/instagram/callback (khai báo ở Facebook Login → Valid OAuth Redirect URIs).
 * CHƯA thử với app Meta thật, chỉ test với phản hồi giả.
 */
export const IG_SCOPES = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement", "business_management"];

/** Gọi API Instagram qua Graph của Facebook (cùng phiên bản `META_GRAPH_VERSION`). */
export const igBase = (env: Record<string, string | undefined>) => graphBase(env);

export const NO_LINKED_MESSAGE =
  "Không tìm thấy tài khoản Instagram chuyên nghiệp nào liên kết với Fanpage bạn đã chọn. Hãy liên kết Instagram với Fanpage rồi kết nối lại.";

interface IgAccount {
  id?: string;
  username?: string;
  name?: string;
}

/** Page (đã có Page token) → tài khoản Instagram liên kết, hoặc null (hàm thuần trên phản hồi). */
export function linkedInstagram(page: { instagram_business_account?: IgAccount } | null): { id: string; name: string } | null {
  const ig = page?.instagram_business_account;
  if (!ig?.id || !/^\d{1,40}$/.test(ig.id)) return null;
  const name = ig.username ? `@${ig.username}` : ig.name || "Instagram";
  return { id: ig.id, name: name.slice(0, 120) };
}

async function pageInstagram(base: string, page: SubAccount, f: Fetch): Promise<{ id: string; name: string } | null> {
  try {
    const res = await f(
      `${base}/${encodeURIComponent(page.accountId)}?fields=instagram_business_account{id,username,name}&access_token=${encodeURIComponent(page.tokens.accessToken)}`,
      { signal: AbortSignal.timeout(15_000), cache: "no-store" },
    );
    if (!res.ok) return null;
    return linkedInstagram((await res.json().catch(() => null)) as { instagram_business_account?: IgAccount } | null);
  } catch {
    return null;
  }
}

export const instagram: OAuthProvider = {
  id: "instagram",
  label: "Instagram",
  scopes: IG_SCOPES,
  requiredScopes: ["instagram_basic", "instagram_content_publish", "pages_show_list"],
  configured: (env) => !!env.META_APP_ID?.trim() && !!env.META_APP_SECRET?.trim(),
  authorizeUrl({ redirectUri, state, env }) {
    const q = new URLSearchParams({ client_id: env.META_APP_ID ?? "", redirect_uri: redirectUri, state, response_type: "code" });
    const configId = env.INSTAGRAM_LOGIN_CONFIG_ID?.trim();
    if (configId && /^\d+$/.test(configId)) {
      q.set("config_id", configId);
      q.set("override_default_response_type", "true");
    } else q.set("scope", IG_SCOPES.join(","));
    return `https://www.facebook.com/${graphVersion(env)}/dialog/oauth?${q}`;
  },
  exchange: (args) => facebookPages.exchange(args),
  async listAccounts({ tokens, env, f = fetch }): Promise<SubAccount[]> {
    const pages = await facebookPages.listAccounts!({ tokens, env, f });
    const base = graphBase(env);
    const out: SubAccount[] = [];
    const seen = new Set<string>();
    for (const page of pages.slice(0, 50)) {
      const ig = await pageInstagram(base, page, f);
      if (!ig || seen.has(ig.id)) continue;
      seen.add(ig.id);
      out.push({ accountId: ig.id, accountName: ig.name, tokens: page.tokens });
    }
    if (out.length === 0) throw new OAuthError(NO_LINKED_MESSAGE, "no_instagram");
    return out;
  },
  async refresh(args): Promise<TokenSet> {
    if (!decodeFbRefresh(args.refreshToken).p) throw new OAuthError("Quyền đăng lên Instagram đã hết hạn hoặc bị thu hồi. Hãy kết nối lại Instagram.", "revoked", 401);
    return facebookPages.refresh(args);
  },
};
