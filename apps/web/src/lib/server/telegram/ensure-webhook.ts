import "server-only";
import { createHash } from "node:crypto";

/**
 * Tự đăng ký webhook của bot với Telegram (thay cho việc chạy tay scripts/telegram-set-webhook.mjs).
 * Gọi lại setWebhook mỗi khi token / secret / địa chỉ site đổi (so theo dấu băm trong bộ nhớ tiến trình),
 * nên khởi động lại hay đổi token là tự đăng ký lại. Không ném lỗi, không ghi token ra nhật ký.
 */

let doneFor = "";
let inflight: Promise<void> | null = null;

export function webhookUrl(site: string | undefined): string | null {
  const s = (site ?? "").trim().replace(/\/+$/, "");
  return /^https:\/\/[^/\s]+$/.test(s) ? `${s}/api/telegram/webhook` : null;
}

export async function ensureTelegramWebhook(env: Record<string, string | undefined> = process.env, fetchFn: typeof fetch = fetch): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const url = webhookUrl(env.NEXT_PUBLIC_SITE_URL);
  if (!token || !secret || !/^[A-Za-z0-9_-]{16,256}$/.test(secret) || !url) return;
  const sig = createHash("sha256").update(`${token}\n${secret}\n${url}`).digest("hex");
  if (sig === doneFor) return;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await fetchFn(`https://api.telegram.org/bot${token}/setWebhook`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, secret_token: secret, allowed_updates: ["message"] }),
        signal: AbortSignal.timeout(10_000),
      });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
      if (res.ok && j?.ok) {
        doneFor = sig;
        console.log("[telegram] đã đăng ký webhook:", url);
      } else {
        console.warn("[telegram] đăng ký webhook lỗi:", res.status, (j?.description ?? "").slice(0, 120));
      }
    } catch (e) {
      console.warn("[telegram] đăng ký webhook lỗi:", e instanceof Error ? e.name : "lỗi");
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Chỉ để test. */
export function _resetWebhookMemo() {
  doneFor = "";
  inflight = null;
}
