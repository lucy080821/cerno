import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { ComputationSummary } from "@/lib/server/alerts/compute";
import type { AlertEmailInput } from "@/lib/server/mail/alert-email";
import type { ReportFacts } from "@/lib/server/reports/facts";
import { clip, MAX_TEXT, sendTelegram } from "./api";
import { botUsername, telegramConfigured, telegramMissing, telegramReady } from "./config";
import { createLinkToken, LINK_TTL_MS, linkSecret, verifyLinkToken } from "./link-token";
import { buildAlertChatText, buildReportChatText } from "./text";
import { handleTelegramUpdate, REPLY, type WebhookDeps } from "./webhook";

const KEY = randomBytes(32).toString("base64");
const UID = "3f2b8a1c-5d4e-4f6a-9b7c-1a2b3c4d5e6f";
const secret = linkSecret({ TOKEN_ENCRYPTION_KEY: KEY });

describe("mã nối Telegram", () => {
  it("tạo rồi kiểm lại ra đúng người dùng, vừa đủ cho Telegram (≤ 64, chỉ A-Za-z0-9_-)", () => {
    const t = createLinkToken(UID, secret);
    expect(t.length).toBeLessThanOrEqual(64);
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(verifyLinkToken(t, secret)).toBe(UID);
  });
  it("hết hạn sau 15 phút", () => {
    const now = Date.now();
    const t = createLinkToken(UID, secret, now);
    expect(verifyLinkToken(t, secret, now + LINK_TTL_MS - 2000)).toBe(UID);
    expect(verifyLinkToken(t, secret, now + LINK_TTL_MS + 2000)).toBeNull();
  });
  it("sửa một ký tự, khoá khác, rác, quá dài đều bị từ chối", () => {
    const t = createLinkToken(UID, secret);
    const bad = t.slice(0, 5) + (t[5] === "A" ? "B" : "A") + t.slice(6);
    expect(verifyLinkToken(bad, secret)).toBeNull();
    expect(verifyLinkToken(t, linkSecret({ TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64") }))).toBeNull();
    expect(verifyLinkToken("", secret)).toBeNull();
    expect(verifyLinkToken(null, secret)).toBeNull();
    expect(verifyLinkToken("a".repeat(65), secret)).toBeNull();
    expect(verifyLinkToken("không hợp lệ!", secret)).toBeNull();
  });
  it("userId lạ và khoá sai độ dài bị từ chối khi tạo", () => {
    expect(() => createLinkToken("abc", secret)).toThrow();
    expect(() => linkSecret({ TOKEN_ENCRYPTION_KEY: "xx" })).toThrow();
  });
});

describe("cấu hình", () => {
  const TOKEN = "123456789:AAE18NabcdefghijklmnopqrstuvwxyzAB";
  const SECRET = "a".repeat(32);
  it("chỉ bật khi token đúng định dạng; sẵn sàng khi đủ tên bot, secret và khoá", () => {
    expect(telegramConfigured({})).toBe(false);
    expect(telegramConfigured({ TELEGRAM_BOT_TOKEN: ` ${TOKEN} ` })).toBe(true);
    expect(telegramConfigured({ TELEGRAM_BOT_TOKEN: "TOKEN_MỚI_TỪ_BOTFATHER" })).toBe(false);
    expect(telegramConfigured({ TELEGRAM_BOT_TOKEN: "1:abc" })).toBe(false);
    expect(botUsername({ TELEGRAM_BOT_USERNAME: "@CernoBot" })).toBe("CernoBot");
    expect(botUsername({ TELEGRAM_BOT_USERNAME: "cerno" })).toBe("");
    const full = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_USERNAME: "cerno_ai_bot", TELEGRAM_WEBHOOK_SECRET: SECRET, TOKEN_ENCRYPTION_KEY: KEY };
    expect(telegramReady(full)).toBe(true);
    expect(telegramReady({ ...full, TELEGRAM_WEBHOOK_SECRET: "CHUỖI_NGẪU_NHIÊN_32_KÝ_TỰ" })).toBe(false);
    expect(telegramMissing({ ...full, TELEGRAM_WEBHOOK_SECRET: "ngắn" })).toEqual(["TELEGRAM_WEBHOOK_SECRET"]);
    expect(telegramMissing({})).toEqual(["TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME", "TELEGRAM_WEBHOOK_SECRET", "TOKEN_ENCRYPTION_KEY"]);
  });
});

describe("sendTelegram", () => {
  const env = { TELEGRAM_BOT_TOKEN: "123456:secretsecretsecretsecretsecretse" };
  const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  it("gửi chữ thuần, không parse_mode, tắt xem trước link", async () => {
    const f = vi.fn(async () => res(200));
    expect(await sendTelegram("42", "xin chào <b>x</b>", f as unknown as typeof fetch, env)).toEqual({ ok: true });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot123456:secretsecretsecretsecretsecretse/sendMessage");
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ chat_id: "42", text: "xin chào <b>x</b>", disable_web_page_preview: true });
    expect(body.parse_mode).toBeUndefined();
  });
  it("phân loại lỗi", async () => {
    const run = (r: Response) => sendTelegram("1", "x", (async () => r) as unknown as typeof fetch, env);
    expect(await run(res(403))).toEqual({ ok: false, code: "blocked" });
    expect(await run(res(400, { description: "Bad Request: chat not found" }))).toEqual({ ok: false, code: "blocked" });
    expect(await run(res(400, { description: "Bad Request: message is empty" }))).toEqual({ ok: false, code: "send_failed" });
    expect(await run(res(429))).toEqual({ ok: false, code: "rate_limited" });
    expect(await run(res(500))).toEqual({ ok: false, code: "send_failed" });
  });
  it("lỗi mạng không ném; chưa cấu hình thì không gọi", async () => {
    expect(await sendTelegram("1", "x", (async () => { throw new Error("net"); }) as unknown as typeof fetch, env)).toEqual({ ok: false, code: "send_failed" });
    const f = vi.fn();
    expect(await sendTelegram("1", "x", f as unknown as typeof fetch, {})).toEqual({ ok: false, code: "not_configured" });
    expect(f).not.toHaveBeenCalled();
  });
  it("cắt tin quá dài dưới giới hạn 4096 của Telegram", () => {
    expect(clip("a".repeat(10_000)).length).toBeLessThanOrEqual(MAX_TEXT);
    expect(clip("ngắn")).toBe("ngắn");
  });
});

describe("webhook bot", () => {
  function setup(verify: (t: string) => string | null = () => UID, linkOk = true) {
    const sent: string[] = [];
    const deps: WebhookDeps = {
      verify,
      link: vi.fn(async () => linkOk),
      unlink: vi.fn(async () => 1),
      reply: vi.fn(async (_c: string, t: string) => void sent.push(t)),
    };
    return { deps, sent };
  }
  const msg = (text: string, type = "private", id: unknown = 777) => ({ message: { text, chat: { id, type }, from: { first_name: "An", username: "an_ng" } } });

  it("/start <mã hợp lệ> nối cuộc trò chuyện với tài khoản", async () => {
    const { deps, sent } = setup();
    await handleTelegramUpdate(msg("/start abc123"), deps);
    expect(deps.link).toHaveBeenCalledWith(UID, "777", "An @an_ng");
    expect(sent).toEqual([REPLY.linked]);
  });
  it("mã sai hoặc hết hạn: báo, không nối", async () => {
    const { deps, sent } = setup(() => null);
    await handleTelegramUpdate(msg("/start xyz"), deps);
    expect(deps.link).not.toHaveBeenCalled();
    expect(sent).toEqual([REPLY.badToken]);
  });
  it("nối lỗi thì báo lỗi", async () => {
    const { deps, sent } = setup(() => UID, false);
    await handleTelegramUpdate(msg("/start abc"), deps);
    expect(sent).toEqual([REPLY.failed]);
  });
  it("/stop bỏ liên kết, /start@tên_bot cũng hiểu", async () => {
    const { deps, sent } = setup();
    await handleTelegramUpdate(msg("/stop"), deps);
    expect(deps.unlink).toHaveBeenCalledWith("777");
    await handleTelegramUpdate(msg("/start@CernoBot tok"), deps);
    expect(sent).toEqual([REPLY.stopped, REPLY.linked]);
  });
  it("nhóm/kênh, chat id lạ, không có tin: bỏ qua im lặng", async () => {
    const { deps, sent } = setup();
    await handleTelegramUpdate(msg("/start abc", "group"), deps);
    await handleTelegramUpdate(msg("/start abc", "private", "x; drop"), deps);
    await handleTelegramUpdate({}, deps);
    await handleTelegramUpdate(null as never, deps);
    expect(sent).toEqual([]);
    expect(deps.link).not.toHaveBeenCalled();
  });
  it("tin khác và /start không mã chỉ nhận được hướng dẫn", async () => {
    const { deps, sent } = setup();
    await handleTelegramUpdate(msg("xin chào"), deps);
    await handleTelegramUpdate(msg("/start"), deps);
    expect(sent).toEqual([REPLY.help, REPLY.help]);
    expect(deps.link).not.toHaveBeenCalled();
  });
});

const summary: ComputationSummary = { kind: "single", verdict: "firing", label: "hôm nay (13/11/2025)", value: 7_000_000, prev: null, changePct: null };
const alert: AlertEmailInput = {
  appName: "Cerno", kind: "fire", ruleName: "Doanh thu thấp\nDòng giả: bấm vào đây", dashboardName: "Báo cáo bán hàng", dashboardUrl: "https://cerno.cloud/d/1",
  sentence: "Tổng Doanh thu hôm nay thấp hơn 10.000.000", summary, thresholdText: "thấp hơn 10.000.000",
  snoozeUrl: "https://cerno.cloud/unsubscribe?t=s", muteUrl: "https://cerno.cloud/unsubscribe?t=m", unsubscribeUrl: "https://cerno.cloud/unsubscribe?t=u",
};

describe("tin cảnh báo", () => {
  it("có tiêu đề, giá trị, link và cách ngừng nhận; tên luật không xuống dòng giả được", () => {
    const t = buildAlertChatText(alert);
    expect(t.split("\n")[0]).toBe("🔴 CẢNH BÁO · ALERT: Doanh thu thấp Dòng giả: bấm vào đây");
    expect(t).toContain("7.000.000");
    expect(t).toContain("Mở dashboard · Open dashboard: https://cerno.cloud/d/1");
    expect(t).toContain("Tạm hoãn 24 giờ · Snooze 24 hours: https://cerno.cloud/unsubscribe?t=s");
    expect(t).toContain("/stop");
    expect(t.length).toBeLessThanOrEqual(MAX_TEXT);
  });
  it("song ngữ: có phần tiếng Việt, dải ENGLISH VERSION và phần tiếng Anh", () => {
    const t = buildAlertChatText({ ...alert, en: { sentence: "Total Revenue today is below 10,000,000", thresholdText: "below 10,000,000", label: "today (13/11/2025)", explain: "Revenue fell." }, explain: "Doanh thu giảm." });
    const [vi, en] = t.split("ENGLISH VERSION");
    expect(vi).toContain("Điều kiện cảnh báo đã xảy ra.");
    expect(vi).toContain("Nhận định: Doanh thu giảm.");
    expect(en).toContain("The alert condition has occurred.");
    expect(en).toContain("Total Revenue today is below 10,000,000.");
    expect(en).toContain("• Current value: 7.000.000");
    expect(en).toContain("Insight: Revenue fell.");
    expect(en).not.toContain("Điều kiện cảnh báo");
    expect(t).toContain("Send /stop");
  });
  it("các loại khác nhau có nhãn riêng; luật theo nhóm liệt kê nhóm", () => {
    expect(buildAlertChatText({ ...alert, kind: "recover" })).toContain("🟢 ĐÃ BÌNH THƯỜNG");
    expect(buildAlertChatText({ ...alert, kind: "error", summary: null, errorText: "Cột bị xoá" })).toContain("Cột bị xoá");
    const g = buildAlertChatText({ ...alert, groups: { groupBy: "Kênh", items: [{ name: "Shopee", detail: "−20%" }], more: 3 } });
    expect(g).toContain("• Shopee: −20%");
    expect(g).toContain("và 3 nhóm khác");
  });
});

describe("tin báo cáo", () => {
  const num = (text: string, short = text) => ({ value: 0, text, short }) as never;
  const facts = {
    mode: "compare",
    period: { label: "Tuần 10/11–16/11" },
    prevPeriod: { label: "Tuần trước" },
    updatedAt: null,
    kpis: [{ title: "Doanh thu", value: num("125.400.000 đ"), growthText: "+12,3%", dir: "up" }],
    movers: [{ chart: "Theo kênh", up: [{ name: "Shopee", delta: { text: "5.000.000", short: "+5 triệu" } }], down: [{ name: "TikTok", delta: { text: "−2.000.000", short: "−2 triệu" } }] }],
    notes: [],
  } as unknown as ReportFacts;
  const base = { dashboardName: "Cửa hàng", recipientName: "Lan", facts, body: null, dashboardUrl: "https://cerno.cloud/overview", unsubscribeUrl: "https://cerno.cloud/unsubscribe?t=u" };
  it("có chỉ số, nhóm tăng giảm, link và huỷ nhận", () => {
    const t = buildReportChatText(base);
    expect(t).toContain("📊 Báo cáo · Report: Cửa hàng");
    expect(t).toContain("Kính gửi anh/chị Lan,");
    expect(t).toContain("• Doanh thu: 125.400.000 đ (▲ +12,3%)");
    expect(t).toContain("Tăng (Theo kênh): Shopee (+5.000.000)");
    expect(t).toContain("Huỷ nhận báo cáo này · Unsubscribe: https://cerno.cloud/unsubscribe?t=u");
    const [, en] = t.split("ENGLISH VERSION");
    expect(en).toContain("Dear Lan,");
    expect(en).toContain("Key metrics:");
    expect(en).toContain("Up (");
  });
  it("có phần AI thì thêm tóm tắt, điểm nổi bật, đề xuất; dài mấy cũng không vượt giới hạn", () => {
    const body = { executiveSummary: "Doanh thu tăng.", highlights: ["Shopee tăng"], concerns: ["TikTok giảm"], analysis: "", actions: ["Tăng quảng cáo"] } as never;
    const t = buildReportChatText({ ...base, body });
    expect(t).toContain("Doanh thu tăng.");
    expect(t).toContain("✓ Shopee tăng");
    expect(t).toContain("! TikTok giảm");
    expect(t).toContain("1. Tăng quảng cáo");
    const long = buildReportChatText({ ...base, body: { ...(body as object), executiveSummary: "x ".repeat(5000) } as never });
    expect(long.length).toBeLessThanOrEqual(MAX_TEXT);
  });
});
