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
export type OAuthErrorCode = "revoked" | "denied" | "failed" | "missing_scope" | "no_account" | "no_instagram" | "not_configured" | "plan_limit";

export class OAuthError extends Error {
  /** Chi tiết cho nhật ký chẩn đoán (không hiện cho người dùng, không chứa token). */
  detail?: string;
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
  /**
   * Nhà cung cấp mà một lần đăng nhập cho NHIỀU tài khoản (Facebook: nhiều Fanpage). Có hàm này thì callback không lưu ngay
   * mà lưu tạm danh sách (mã hoá, 15 phút) để người dùng tick chọn tài khoản muốn kết nối.
   */
  listAccounts?(args: { tokens: TokenSet; env: Record<string, string | undefined>; f?: Fetch }): Promise<SubAccount[]>;
  /**
   * Nhà cung cấp thường KHÔNG cấp refresh token (LinkedIn: chỉ đối tác được duyệt mới có). Khi đó access token được lưu cả vào chỗ
   * của refresh token (để thu hồi được khi ngắt), và lúc hết hạn `refresh` báo `revoked` để giao diện nhắc kết nối lại.
   */
  refreshless?: boolean;
  /** Thu hồi quyền ở phía nhà cung cấp (làm hết sức). */
  revoke?(args: { token: string; f?: Fetch }): Promise<void>;
}

/** Một tài khoản con (vd một Fanpage) kèm token riêng của nó. */
export interface SubAccount {
  accountId: string;
  accountName: string;
  tokens: TokenSet;
}
