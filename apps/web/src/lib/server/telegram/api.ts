import { telegramConfigured } from "./config";

/** Gọi Bot API của Telegram. Không bao giờ ghi token hay nội dung tin nhắn ra nhật ký. */

export type TelegramSend =
  | { ok: true }
  /** blocked = người dùng đã chặn bot hoặc xoá cuộc trò chuyện (nên bỏ liên kết). */
  | { ok: false; code: "not_configured" | "blocked" | "rate_limited" | "send_failed" };

type FetchFn = typeof fetch;

/** Telegram giới hạn 4096 ký tự mỗi tin; chừa dư cho an toàn. */
export const MAX_TEXT = 3800;

export const clip = (s: string, n = MAX_TEXT) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

async function call(method: string, body: Record<string, unknown>, fetchFn: FetchFn, env: Record<string, string | undefined>): Promise<TelegramSend> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false, code: "not_configured" };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (res.ok) return { ok: true };
    if (res.status === 403) return { ok: false, code: "blocked" };
    if (res.status === 429) return { ok: false, code: "rate_limited" };
    // 400 "chat not found" cũng nghĩa là cuộc trò chuyện không còn.
    if (res.status === 400) {
      const j = (await res.json().catch(() => null)) as { description?: string } | null;
      if (/chat not found|user is deactivated|bot was blocked/i.test(j?.description ?? "")) return { ok: false, code: "blocked" };
    }
    return { ok: false, code: "send_failed" };
  } catch {
    return { ok: false, code: "send_failed" };
  } finally {
    clearTimeout(timer);
  }
}

/** Gửi chữ thuần (KHÔNG dùng parse_mode, nên chữ lấy từ dữ liệu người dùng không thể chèn định dạng hay link giả). */
export function sendTelegram(chatId: string, text: string, fetchFn: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<TelegramSend> {
  if (!telegramConfigured(env)) return Promise.resolve({ ok: false, code: "not_configured" });
  return call("sendMessage", { chat_id: chatId, text: clip(text), disable_web_page_preview: true }, fetchFn, env);
}
