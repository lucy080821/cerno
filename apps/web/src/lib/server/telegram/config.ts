/** Cấu hình bot Telegram (biến môi trường ở máy chủ). Không có `TELEGRAM_BOT_TOKEN` thì tính năng tự tắt, email vẫn chạy. */
export const telegramConfigured = (env: Record<string, string | undefined> = process.env) => !!env.TELEGRAM_BOT_TOKEN?.trim();

/** Tên bot (không có @), dùng dựng link `https://t.me/<tên>?start=<mã>`. */
export const botUsername = (env: Record<string, string | undefined> = process.env) => (env.TELEGRAM_BOT_USERNAME ?? "").trim().replace(/^@/, "");

/** Bộ nối Telegram dùng được hay chưa (cần cả token, tên bot và khoá ký mã nối). */
export const telegramReady = (env: Record<string, string | undefined> = process.env) =>
  telegramConfigured(env) && !!botUsername(env) && !!env.TOKEN_ENCRYPTION_KEY;

/** Tên các biến môi trường CÒN THIẾU để dùng Telegram (chỉ tên, không bao giờ trả giá trị). */
export function telegramMissing(env: Record<string, string | undefined> = process.env): string[] {
  const out: string[] = [];
  if (!telegramConfigured(env)) out.push("TELEGRAM_BOT_TOKEN");
  if (!botUsername(env)) out.push("TELEGRAM_BOT_USERNAME");
  if (!env.TOKEN_ENCRYPTION_KEY) out.push("TOKEN_ENCRYPTION_KEY");
  return out;
}

/** Chẩn đoán (chỉ TÊN biến, không bao giờ giá trị): các biến bắt đầu bằng TELEGRAM mà tiến trình đang thấy, kèm "rỗng" nếu giá trị trống. */
export function telegramSeen(env: Record<string, string | undefined> = process.env): string[] {
  return Object.keys(env)
    .filter((k) => k.toUpperCase().includes("TELEGRAM"))
    .map((k) => (env[k]?.trim() ? JSON.stringify(k) : `${JSON.stringify(k)} (rỗng)`))
    .sort();
}
