import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { sendTelegram } from "@/lib/server/telegram/api";
import { telegramConfigured } from "@/lib/server/telegram/config";
import { linkSecret, verifyLinkToken } from "@/lib/server/telegram/link-token";
import { linkTelegram, unlinkChat } from "@/lib/server/telegram/store";
import { handleTelegramUpdate, type TelegramUpdate } from "@/lib/server/telegram/webhook";
import { LARGE_BODY, readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** So sánh hằng thời gian header bí mật Telegram gửi kèm mỗi lượt (đặt khi gọi setWebhook). */
function secretOk(header: string | null): boolean {
  const want = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  if (want.length < 16 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Telegram gọi vào đây khi có người nhắn bot. Luôn trả 200 sau khi xác thực để Telegram không gửi lại. */
export async function POST(req: NextRequest) {
  await ensureRuntimeConfig();
  if (!telegramConfigured() || !secretOk(req.headers.get("x-telegram-bot-api-secret-token"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const update = (await readJson(req, LARGE_BODY)) as TelegramUpdate | null;
  if (!update) return NextResponse.json({ ok: true });
  try {
    const admin = createAdminClient();
    const secret = linkSecret();
    await handleTelegramUpdate(update, {
      verify: (t) => verifyLinkToken(t, secret),
      link: (userId, chatId, label) => linkTelegram(admin, userId, chatId, label),
      unlink: (chatId) => unlinkChat(admin, chatId),
      reply: (chatId, text) => sendTelegram(chatId, text),
    });
  } catch (e) {
    console.error("[telegram webhook]", e instanceof Error ? e.message : e);
  }
  return NextResponse.json({ ok: true });
}
