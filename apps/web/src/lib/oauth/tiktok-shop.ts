import { OAuthError, type Fetch, type OAuthProvider, type TokenSet } from "./types";

/**
 * TikTok Shop Open API (người bán đơn hàng/sản phẩm). Khác Google:
 * - Quyền (scope) KHÔNG xin trong URL: chúng được bật ở app trên Partner Center, người bán chỉ bấm "Authorize".
 * - Link cấp quyền dựng từ `service_id` của dịch vụ (Partner Center → App & Service); TikTok quay về redirect URL với `?code=&state=`.
 * - Đổi mã/làm mới token là yêu cầu GET tới auth.tiktok-shops.com, kèm app_key + app_secret trên query (chỉ chạy ở máy chủ).
 * - Phản hồi token đã có `open_id` và `seller_name` nên không cần gọi thêm để nhận diện tài khoản.
 *
 * CHƯA kiểm chứng với app thật (viết theo tài liệu): tên trường phản hồi, mã lỗi khi refresh token hết hạn. Việc đầu tiên khi có
 * khoá thật: kết nối thử một shop và đối chiếu `parseTokenResponse` + `looksRevoked` bên dưới.
 */
const AUTHORIZE = "https://services.tiktokshop.com/open/authorize";
const AUTH_API = "https://auth.tiktok-shops.com/api/v2/token";

interface TokenData {
  access_token?: string;
  access_token_expire_in?: number;
  refresh_token?: string;
  refresh_token_expire_in?: number;
  open_id?: string;
  seller_name?: string;
  granted_scopes?: unknown;
}
interface TokenResponse {
  code?: number;
  message?: string;
  data?: TokenData;
}

type Env = Record<string, string | undefined>;

/**
 * `access_token_expire_in` trong tài liệu là mốc Unix (giây), nhưng chấp nhận cả dạng "còn bao nhiêu giây" cho chắc.
 * Không hợp lệ thì coi như 1 giờ (lần sau sẽ làm mới sớm).
 */
export function expiryMs(value: unknown, now: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return now + 3600_000;
  return n > 1e9 ? n * 1000 : now + n * 1000;
}

/** Lỗi do refresh token hết hạn/bị thu hồi (phải kết nối lại), khác lỗi tạm thời. Dựa vào thông điệp vì chưa có bảng mã lỗi xác nhận. */
export function looksRevoked(message: string | undefined): boolean {
  return /refresh.?token|auth.?code|revok|expired|invalid.*token|token.*invalid|unauthori[sz]ed|deauthori[sz]/i.test(message ?? "");
}

export function parseTokenResponse(json: TokenResponse, now: number): TokenSet {
  const d = json.data;
  if (!d?.access_token || !d.open_id) throw new OAuthError("TikTok Shop không trả đủ thông tin kết nối.", "failed", 502);
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token,
    expiresAt: expiryMs(d.access_token_expire_in, now),
    scopes: Array.isArray(d.granted_scopes) ? d.granted_scopes.filter((s): s is string => typeof s === "string") : [],
    account: { accountId: String(d.open_id).slice(0, 120), accountName: String(d.seller_name || "Shop TikTok").slice(0, 120) },
  };
}

async function tokenCall(path: "get" | "refresh", params: Record<string, string>, env: Env, f: Fetch, now: number): Promise<TokenSet> {
  const q = new URLSearchParams({ app_key: env.TIKTOK_SHOP_APP_KEY ?? "", app_secret: env.TIKTOK_SHOP_APP_SECRET ?? "", ...params });
  let res: Response;
  try {
    res = await f(`${AUTH_API}/${path}?${q}`, { method: "GET", headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch {
    throw new OAuthError("Không kết nối được tới TikTok Shop, thử lại sau.", "failed", 502);
  }
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  // Thành công = HTTP 200 và code 0. TikTok báo lỗi nghiệp vụ bằng `code` khác 0 (có thể vẫn HTTP 200).
  if (!res.ok || json.code !== 0) {
    if (path === "refresh" && looksRevoked(json.message)) throw new OAuthError("Quyền truy cập đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.", "revoked", 401);
    throw new OAuthError("TikTok Shop từ chối yêu cầu kết nối.", "failed", 502);
  }
  return parseTokenResponse(json, now);
}

export const tiktokShop: OAuthProvider = {
  id: "tiktok_shop",
  label: "TikTok Shop",
  // Quyền cấu hình ở Partner Center, không xin ở đây; chưa bắt buộc quyền nào vì tên quyền chưa được đối chiếu với app thật.
  scopes: [],
  requiredScopes: [],
  configured: (env) => !!env.TIKTOK_SHOP_APP_KEY?.trim() && !!env.TIKTOK_SHOP_APP_SECRET?.trim() && !!env.TIKTOK_SHOP_SERVICE_ID?.trim(),
  authorizeUrl({ state, env }) {
    // redirect_uri không đi theo URL: TikTok dùng Redirect URL đã khai báo ở Partner Center (phải khớp `/api/oauth/tiktok_shop/callback`).
    return `${AUTHORIZE}?${new URLSearchParams({ service_id: env.TIKTOK_SHOP_SERVICE_ID ?? "", state })}`;
  },
  exchange: ({ code, env, f = fetch }) => tokenCall("get", { auth_code: code, grant_type: "authorized_code" }, env, f, Date.now()),
  // Refresh token có thể xoay vòng: `getAccessToken` lưu refresh token mới nếu có.
  refresh: ({ refreshToken, env, f = fetch }) => tokenCall("refresh", { refresh_token: refreshToken, grant_type: "refresh_token" }, env, f, Date.now()),
};
