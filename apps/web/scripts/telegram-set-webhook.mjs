// Đăng ký webhook cho bot Telegram của Cerno (chạy MỘT lần sau khi đặt biến môi trường, và mỗi khi đổi tên miền).
//   node apps/web/scripts/telegram-set-webhook.mjs            # đăng ký
//   node apps/web/scripts/telegram-set-webhook.mjs --info     # xem trạng thái hiện tại
//   node apps/web/scripts/telegram-set-webhook.mjs --delete   # gỡ webhook
// Cần trong .env ở gốc repo: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET (chuỗi ngẫu nhiên 16–256 ký tự A-Za-z0-9_-),
// NEXT_PUBLIC_SITE_URL (https://tên-miền). Không in token ra màn hình.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
try {
  for (const line of fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {
  /* không có .env: dùng biến môi trường hiện có */
}

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
const arg = process.argv[2];

if (!token) {
  console.error("Thiếu TELEGRAM_BOT_TOKEN.");
  process.exit(1);
}

async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.ok) throw new Error(`${method}: ${j.description ?? res.status}`);
  return j.result;
}

try {
  if (arg === "--info") {
    const i = await call("getWebhookInfo");
    console.log({ url: i.url, pending: i.pending_update_count, lastError: i.last_error_message ?? null });
  } else if (arg === "--delete") {
    await call("deleteWebhook");
    console.log("Đã gỡ webhook.");
  } else {
    if (!secret || !/^[A-Za-z0-9_-]{16,256}$/.test(secret)) throw new Error("TELEGRAM_WEBHOOK_SECRET phải dài 16–256 ký tự, chỉ gồm A-Za-z0-9_-");
    if (!/^https:\/\//.test(site)) throw new Error("NEXT_PUBLIC_SITE_URL phải là địa chỉ https (Telegram chỉ gọi webhook qua HTTPS).");
    const url = `${site}/api/telegram/webhook`;
    await call("setWebhook", { url, secret_token: secret, allowed_updates: ["message"], drop_pending_updates: true });
    console.log(`Đã đăng ký webhook: ${url}`);
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
