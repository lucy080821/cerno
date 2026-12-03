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

/** Biến cấu hình mà máy chủ Cerno mong đợi (chỉ để chẩn đoán: kiểm biến nào tiến trình KHÔNG thấy). */
const EXPECTED = [
  "TELEGRAM_WEBHOOK_SECRET", "TELEGRAM_BOT_USERNAME", "TELEGRAM_BOT_TOKEN", "YOUTUBE_API_KEY", "AI_MONTHLY_BUDGET_USD",
  "AI_USER_MONTHLY_PAID", "AI_USER_DAILY_PAID", "ANTHROPIC_API_KEY", "UNSUBSCRIBE_SECRET", "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
  "TOKEN_ENCRYPTION_KEY", "GROQ_API_KEY", "CRON_SECRET", "MAIL_APP_PASSWORD", "MAIL_USER", "MAIL_FROM_NAME",
];

/** Chẩn đoán (chỉ TÊN biến, không bao giờ giá trị): biến mong đợi mà tiến trình không thấy, và tổng số biến tiến trình có. */
export function telegramSeen(env: Record<string, string | undefined> = process.env): string[] {
  const absent = EXPECTED.filter((k) => !env[k]?.trim());
  const stale = ["NEXT_PUBLIC_SITE_URLHTTP", "NEXT_PUBLIC_OPERATOR_ADDRESS", "MAIL_FROM_NAME"].filter((k) => env[k]?.trim());
  return [
    `tiến trình có ${Object.keys(env).length} biến`,
    absent.length ? `không thấy: ${absent.join(", ")}` : "thấy đủ các biến mong đợi",
    stale.length ? `biến đã xoá khỏi bảng điều khiển nhưng tiến trình vẫn còn: ${stale.join(", ")}` : "biến đã xoá không còn trong tiến trình",
  ];
}
