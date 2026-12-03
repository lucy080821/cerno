import { ensureRuntimeConfig } from "./lib/server/runtime-config";
import { ensureTelegramWebhook } from "./lib/server/telegram/ensure-webhook";

export async function initNode() {
  await ensureRuntimeConfig(true);
  void ensureTelegramWebhook();
}
