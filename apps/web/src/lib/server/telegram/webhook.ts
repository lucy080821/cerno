/**
 * Xử lý tin nhắn Telegram gửi tới bot (thuần, nhận phụ thuộc để kiểm thử). Chỉ hiểu 3 việc:
 *  - `/start <mã>`: nối cuộc trò chuyện này với tài khoản Cerno đã tạo mã (mã ký HMAC, hết hạn 15 phút);
 *  - `/stop`: bỏ liên kết;
 *  - mọi thứ khác: chỉ dẫn ngắn. Chỉ nhận cuộc trò chuyện RIÊNG (không nhóm, kênh).
 */
export interface TelegramUpdate {
  message?: {
    text?: unknown;
    chat?: { id?: unknown; type?: unknown };
    from?: { first_name?: unknown; username?: unknown };
  };
}

export interface WebhookDeps {
  verify(token: string): string | null;
  link(userId: string, chatId: string, label: string): Promise<boolean>;
  unlink(chatId: string): Promise<number>;
  reply(chatId: string, text: string): Promise<unknown>;
}

export const REPLY = {
  linked: "✅ Đã kết nối. Từ giờ các báo cáo và cảnh báo bạn bật Telegram sẽ được gửi vào đây.\nConnected. Reports and alerts you enabled for Telegram will arrive here.\n\nGõ /stop để ngừng nhận.",
  badToken: "Mã kết nối không hợp lệ hoặc đã hết hạn (15 phút). Hãy quay lại Cerno và bấm “Kết nối Telegram” để lấy link mới.\nThe code is invalid or expired. Go back to Cerno and press “Connect Telegram” for a new link.",
  failed: "Chưa kết nối được, bạn thử lại sau ít phút nhé.\nCould not connect, please try again in a few minutes.",
  stopped: "Đã ngừng gửi tin qua Telegram. Bạn vẫn nhận email như cài đặt.\nStopped. You will still get email as configured.",
  nothing: "Bạn chưa kết nối Telegram với Cerno.\nThis chat is not connected to Cerno.",
  help: "Đây là bot gửi báo cáo và cảnh báo của Cerno. Để kết nối, vào Cerno → Cảnh báo (hoặc Báo cáo định kỳ) → Kết nối Telegram.\nThis is the Cerno reports and alerts bot. To connect, open Cerno → Alerts → Connect Telegram.",
} as const;

export async function handleTelegramUpdate(update: TelegramUpdate, deps: WebhookDeps): Promise<void> {
  const m = update?.message;
  const chat = m?.chat;
  if (!m || !chat || chat.type !== "private") return;
  const chatId = typeof chat.id === "number" || typeof chat.id === "string" ? String(chat.id) : "";
  if (!/^-?\d{1,20}$/.test(chatId)) return;
  const text = typeof m.text === "string" ? m.text.trim().slice(0, 200) : "";
  const cmd = /^\/(start|stop)(?:@\w+)?(?:\s+(\S+))?$/i.exec(text);

  if (!cmd) return void (await deps.reply(chatId, REPLY.help));
  if (cmd[1]!.toLowerCase() === "stop") {
    const n = await deps.unlink(chatId);
    return void (await deps.reply(chatId, n > 0 ? REPLY.stopped : REPLY.nothing));
  }
  if (!cmd[2]) return void (await deps.reply(chatId, REPLY.help));
  const userId = deps.verify(cmd[2]);
  if (!userId) return void (await deps.reply(chatId, REPLY.badToken));
  const from = m.from;
  const label = [typeof from?.first_name === "string" ? from.first_name : "", typeof from?.username === "string" ? `@${from.username}` : ""].filter(Boolean).join(" ");
  const ok = await deps.link(userId, chatId, label);
  await deps.reply(chatId, ok ? REPLY.linked : REPLY.failed);
}
