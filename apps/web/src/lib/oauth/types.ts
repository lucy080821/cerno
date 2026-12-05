/** Lớp OAuth dùng chung: mỗi nhà cung cấp (Google/YouTube, sau này TikTok, Meta) chỉ cần cài `OAuthProvider`. */

export type Fetch = typeof fetch;

export interface TokenSet {
  accessToken: string;
  /** Có khi lần cấp quyền đầu tiên; lần làm mới thường không có. */
  refreshToken?: string;
  /** Mốc hết hạn của access token (ms từ epoch). */
  expiresAt: number;
  /** Các quyền thật sự được cấp (người dùng có thể bỏ tích một số quyền). */
  scopes: string[];
  /** Nhà cung cấp trả luôn thông tin tài khoản cùng token (TikTok Shop) thì điền ở đây, khỏi gọi `identify`. */
  account?: AccountInfo;
}

export interface AccountInfo {
  accountId: string;
  accountName: string;
}

/** `revoked`: người dùng đã thu hồi quyền / token hết hạn, phải kết nối lại. `denied`: người dùng bấm Từ chối. `failed`: lỗi khác. */
export type OAuthErrorCode = "revoked" | "denied" | "failed" | "missing_scope" | "no_account" | "not_configured";

export class OAuthError extends Error {
  constructor(message: string, readonly code: OAuthErrorCode, readonly status = 400) {
    super(message);
  }
}

export interface OAuthProvider {
  /** Mã ổn định, lưu ở `oauth_connections.provider` và nằm trên URL. */
  id: string;
  label: string;
  /** Quyền xin khi kết nối. */
  scopes: string[];
  /** Quyền bắt buộc phải được cấp (thiếu thì từ chối kết nối thay vì lưu một kết nối hỏng). */
  requiredScopes: string[];
  configured(env: Record<string, string | undefined>): boolean;
  authorizeUrl(args: { redirectUri: string; state: string; env: Record<string, string | undefined> }): string;
  exchange(args: { code: string; redirectUri: string; env: Record<string, string | undefined>; f?: Fetch }): Promise<TokenSet>;
  refresh(args: { refreshToken: string; env: Record<string, string | undefined>; f?: Fetch }): Promise<TokenSet>;
  /** Bắt buộc nếu `exchange` không trả `account`. */
  identify?(args: { accessToken: string; f?: Fetch }): Promise<AccountInfo>;
  /** Thu hồi quyền ở phía nhà cung cấp (làm hết sức). */
  revoke?(args: { token: string; f?: Fetch }): Promise<void>;
}
