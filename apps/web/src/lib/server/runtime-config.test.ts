import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { applyConfigRows, isProtectedKey } from "./runtime-config";
import { _resetWebhookMemo, ensureTelegramWebhook, webhookUrl } from "./telegram/ensure-webhook";
import { telegramMissing, telegramReady } from "./telegram/config";

describe("app_config → process.env", () => {
  it("đặt khoá hợp lệ, thắng biến cũ, bỏ khoá bảo vệ và giá trị trống", () => {
    const env: Record<string, string | undefined> = { TELEGRAM_BOT_TOKEN: "cũ", SUPABASE_SERVICE_ROLE_KEY: "giữ" };
    const applied = applyConfigRows(env, [
      { key: "TELEGRAM_BOT_TOKEN", value: " mới " },
      { key: "TELEGRAM_BOT_USERNAME", value: "cerno_ai_bot" },
      { key: "SUPABASE_SERVICE_ROLE_KEY", value: "đè" },
      { key: "NEXT_PUBLIC_SITE_URL", value: "https://x" },
      { key: "NODE_OPTIONS", value: "--inspect" },
      { key: "lower_case", value: "x" },
      { key: "EMPTY", value: "  " },
      { key: 1, value: "x" },
    ]);
    expect(applied).toEqual(["TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME"]);
    expect(env.TELEGRAM_BOT_TOKEN).toBe("mới");
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBe("giữ");
    expect(env.NEXT_PUBLIC_SITE_URL).toBeUndefined();
    expect(env.NODE_OPTIONS).toBeUndefined();
    expect(env.EMPTY).toBeUndefined();
  });
  it("khoá bảo vệ", () => {
    for (const k of ["PATH", "NEXT_PUBLIC_X", "NODE_ENV", "NEXT_RUNTIME", "__X", "SUPABASE_SERVICE_ROLE_KEY", "a", "X"]) expect(isProtectedKey(k)).toBe(true);
    expect(isProtectedKey("YOUTUBE_API_KEY")).toBe(false);
  });
  it("sau khi nạp từ bảng, Telegram sẵn sàng", () => {
    const env: Record<string, string | undefined> = { TOKEN_ENCRYPTION_KEY: "k" };
    expect(telegramMissing(env)).toEqual(["TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME", "TELEGRAM_WEBHOOK_SECRET"]);
    applyConfigRows(env, [
      { key: "TELEGRAM_BOT_TOKEN", value: "123456789:AAE18NabcdefghijklmnopqrstuvwxyzAB" },
      { key: "TELEGRAM_BOT_USERNAME", value: "@cerno_ai_bot" },
      { key: "TELEGRAM_WEBHOOK_SECRET", value: "s".repeat(32) },
    ]);
    expect(telegramReady(env)).toBe(true);
  });
});

describe("tự đăng ký webhook", () => {
  const env = { TELEGRAM_BOT_TOKEN: "1:abc", TELEGRAM_WEBHOOK_SECRET: "s".repeat(32), NEXT_PUBLIC_SITE_URL: "https://cerno.cloud/" };
  it("địa chỉ webhook chỉ nhận https", () => {
    expect(webhookUrl("https://cerno.cloud/")).toBe("https://cerno.cloud/api/telegram/webhook");
    expect(webhookUrl("http://cerno.cloud")).toBeNull();
    expect(webhookUrl(undefined)).toBeNull();
  });
  it("gọi setWebhook một lần, gọi lại khi đổi secret", async () => {
    _resetWebhookMemo();
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;
    await ensureTelegramWebhook(env, f);
    await ensureTelegramWebhook(env, f);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("/setWebhook");
    expect(calls[0].body).toMatchObject({ url: "https://cerno.cloud/api/telegram/webhook", secret_token: "s".repeat(32) });
    await ensureTelegramWebhook({ ...env, TELEGRAM_WEBHOOK_SECRET: "t".repeat(32) }, f);
    expect(calls).toHaveLength(2);
  });
  it("lỗi thì lần sau thử lại; thiếu secret thì không gọi", async () => {
    _resetWebhookMemo();
    let n = 0;
    const bad = (async () => { n++; return new Response("{}", { status: 500 }); }) as unknown as typeof fetch;
    await ensureTelegramWebhook(env, bad);
    await ensureTelegramWebhook(env, bad);
    expect(n).toBe(2);
    await ensureTelegramWebhook({ ...env, TELEGRAM_WEBHOOK_SECRET: "ngắn" }, bad);
    expect(n).toBe(2);
  });
});
