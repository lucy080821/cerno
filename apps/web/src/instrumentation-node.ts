import { ensureRuntimeConfig } from "./lib/server/runtime-config";
import { ensureTelegramWebhook } from "./lib/server/telegram/ensure-webhook";

export async function initNode() {
  await ensureRuntimeConfig(true);
  void ensureTelegramWebhook();
  // Canh giờ đăng bài chính xác (TikTok và bài Cerno tự đăng), không phải chờ cron 5 phút.
  try {
    const { startPublishTicker } = await import("./lib/server/publish/precise");
    startPublishTicker();
  } catch {
    /* thiếu cấu hình Supabase: cron vẫn đăng */
  }
  const { startSignupTicker } = await import("./lib/server/admin/signup-notify");
  startSignupTicker();
}
