/** Cấu hình bot Telegram (biến môi trường hoặc bảng app_config ở máy chủ). Không có/ sai token thì tính năng tự tắt, email vẫn chạy. */
type Env = Record<string, string | undefined>;

/** Token BotFather có dạng `<số id>:<chuỗi ≥ 30 ký tự>`; chặn giá trị mẫu/dán nhầm (vd "TOKEN_MỚI_TỪ_BOTFATHER"). */
export const validBotToken = (v: string | undefined) => /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test((v ?? "").trim());

/** Secret webhook: 16–256 ký tự A-Za-z0-9_- (quy định của Telegram cho `secret_token`). */
export const validWebhookSecret = (v: string | undefined) => /^[A-Za-z0-9_-]{16,256}$/.test((v ?? "").trim());

export const telegramConfigured = (env: Env = process.env) => validBotToken(env.TELEGRAM_BOT_TOKEN);

/** Tên bot (không có @), dùng dựng link `https://t.me/<tên>?start=<mã>`. Sai định dạng (tên bot phải kết thúc bằng "bot") thì trả rỗng. */
export const botUsername = (env: Env = process.env) => {
  const u = (env.TELEGRAM_BOT_USERNAME ?? "").trim().replace(/^@/, "");
  return /^[A-Za-z][A-Za-z0-9_]{2,31}bot$/i.test(u) ? u : "";
};

/** Bộ nối Telegram dùng được hay chưa (cần token, tên bot, secret webhook để nhận lệnh /start, và khoá ký mã nối). */
export const telegramReady = (env: Env = process.env) => telegramMissing(env).length === 0;

/** Tên các khoá CÒN THIẾU hoặc SAI ĐỊNH DẠNG để dùng Telegram (chỉ tên, không bao giờ trả giá trị). */
export function telegramMissing(env: Env = process.env): string[] {
  const out: string[] = [];
  if (!telegramConfigured(env)) out.push("TELEGRAM_BOT_TOKEN");
  if (!botUsername(env)) out.push("TELEGRAM_BOT_USERNAME");
  if (!validWebhookSecret(env.TELEGRAM_WEBHOOK_SECRET)) out.push("TELEGRAM_WEBHOOK_SECRET");
  if (!env.TOKEN_ENCRYPTION_KEY) out.push("TOKEN_ENCRYPTION_KEY");
  return out;
}
