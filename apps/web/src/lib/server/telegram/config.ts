/** Cấu hình bot Telegram (biến môi trường ở máy chủ). Không có `TELEGRAM_BOT_TOKEN` thì tính năng tự tắt, email vẫn chạy. */
export const telegramConfigured = (env: Record<string, string | undefined> = process.env) => !!env.TELEGRAM_BOT_TOKEN?.trim();

/** Tên bot (không có @), dùng dựng link `https://t.me/<tên>?start=<mã>`. */
export const botUsername = (env: Record<string, string | undefined> = process.env) => (env.TELEGRAM_BOT_USERNAME ?? "").trim().replace(/^@/, "");

/** Bộ nối Telegram dùng được hay chưa (cần cả token, tên bot và khoá ký mã nối). */
export const telegramReady = (env: Record<string, string | undefined> = process.env) =>
  telegramConfigured(env) && !!botUsername(env) && !!env.TOKEN_ENCRYPTION_KEY;
