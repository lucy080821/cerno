import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_PRICE } from "@/lib/limits";
import { verifySignature } from "@/lib/billing/payos-core";
import { createPaymentLink, payosConfig, PayosError, type PayosConfig } from "./payos";
import { reminderMail } from "./reminder-mail";

/** Một tháng Trả phí. Đổi giá ở lib/limits.ts (PLAN_PRICE), không hard-code ở đây. */
export const BILLING_MONTHS = 1;
/** Nội dung chuyển khoản: "Cerno" + mã đơn để đối chiếu với sao kê (PayOS giới hạn 25 ký tự). */
export const descriptionFor = (orderCode: number) => `Cerno ${orderCode}`;
/** Trước khi hết hạn bao nhiêu ngày thì gửi email nhắc gia hạn. */
export const REMIND_DAYS = 3;

export class BillingError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
}

/** Mã đơn ngẫu nhiên 9 chữ số (PayOS yêu cầu số nguyên). */
const newOrderCode = (): number => 100_000_000 + Math.floor(Math.random() * 899_999_999);

/**
 * Tạo đơn trả trước một tháng và link thanh toán. Đơn ở trạng thái `pending` cho đến khi webhook xác nhận đã trả.
 * Chỉ chủ workspace được nâng cấp (đã kiểm ở route).
 */
export async function startCheckout(args: { admin: SupabaseClient; workspaceId: string; userId: string; origin: string; expiresAt?: Date }) {
  const cfg = await payosConfig();
  if (!cfg) throw new BillingError("Thanh toán tự động chưa mở. Hãy liên hệ để nâng cấp.", 503, "not_configured");
  const amount = PLAN_PRICE.paidMonthlyVnd;

  let orderCode = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const candidate = newOrderCode();
    const { error } = await args.admin.from("payments").insert({
      workspace_id: args.workspaceId, order_code: candidate, amount_vnd: amount, months: BILLING_MONTHS, created_by: args.userId,
    });
    if (!error) {
      orderCode = candidate;
      break;
    }
    if (error.code !== "23505") throw new BillingError("Không tạo được đơn thanh toán, thử lại sau.", 502, "db");
  }
  if (!orderCode) throw new BillingError("Không tạo được đơn thanh toán, thử lại sau.", 502, "db");

  try {
    const { checkoutUrl } = await createPaymentLink(cfg, {
      orderCode,
      amount,
      description: descriptionFor(orderCode),
      returnUrl: `${args.origin}/upgrade/return?order=${orderCode}`,
      cancelUrl: `${args.origin}/upgrade?cancelled=1`,
      ...(args.expiresAt ? { expiredAt: Math.floor(args.expiresAt.getTime() / 1000) } : {}),
    });
    await args.admin.from("payments").update({ checkout_url: checkoutUrl }).eq("order_code", orderCode);
    return { checkoutUrl, orderCode };
  } catch (e) {
    await args.admin.from("payments").update({ status: "failed" }).eq("order_code", orderCode);
    if (e instanceof PayosError) throw new BillingError(e.message, 502, "provider");
    throw e;
  }
}

export type WebhookResult = { ok: true; activated: boolean; ping?: true } | { ok: false; reason: "bad_signature" | "bad_body" };

/**
 * Webhook PayOS: kiểm chữ ký, chỉ xử lý khi đã trả thành công, và kích hoạt gói qua hàm SQL `pay_order` (chạy đúng một lần).
 * PayOS gửi đơn mẫu (orderCode 123) khi đăng ký webhook: trả 200 để xác nhận, không làm gì thêm.
 */
export async function handleWebhook(admin: SupabaseClient, body: unknown, cfg: PayosConfig): Promise<WebhookResult> {
  const b = body as { success?: unknown; code?: unknown; signature?: unknown; data?: Record<string, unknown> } | null;
  if (!b || typeof b !== "object" || !b.data || typeof b.data !== "object" || typeof b.signature !== "string") return { ok: false, reason: "bad_body" };
  if (!verifySignature(b.data, b.signature, cfg.checksumKey)) return { ok: false, reason: "bad_signature" };
  const d = b.data;
  if (d.orderCode === 123) return { ok: true, activated: false, ping: true };
  const orderCode = Number(d.orderCode);
  const amount = Number(d.amount);
  if (!Number.isSafeInteger(orderCode) || !Number.isSafeInteger(amount)) return { ok: false, reason: "bad_body" };
  const paid = b.success === true && String(d.code ?? "") === "00";
  if (!paid) return { ok: true, activated: false };
  const { data, error } = await admin.rpc("pay_order", {
    p_order: orderCode,
    p_amount: amount,
    p_ref: typeof d.reference === "string" ? d.reference.slice(0, 120) : null,
  });
  if (error) {
    console.error("[billing] pay_order failed", error.message);
    throw new BillingError("Không ghi được thanh toán.", 500, "db");
  }
  return { ok: true, activated: !!data };
}

export interface BillingJobs {
  expired: number;
  reminded: number;
  reminderFailed: number;
}

/**
 * Việc định kỳ (gọi từ cron báo cáo, mỗi 30 phút): hạ gói đã hết hạn, và trước khi hết hạn `REMIND_DAYS` ngày thì gửi chủ workspace
 * đang BẬT tự gia hạn một email kèm link thanh toán kỳ tiếp (mỗi kỳ hạn chỉ gửi một lần). Tắt tự gia hạn thì không gửi gì, gói chỉ hết hạn.
 */
export async function runBillingJobs(args: {
  admin: SupabaseClient;
  now: Date;
  sendMail: (m: { to: string; subject: string; html: string; text: string }) => Promise<{ ok: boolean }>;
  origin: string;
}): Promise<BillingJobs> {
  const { data: expiredN, error: expireErr } = await args.admin.rpc("expire_paid_plans");
  if (expireErr) console.error("[billing] expire failed", expireErr.message);
  const horizon = new Date(args.now.getTime() + REMIND_DAYS * 86_400_000).toISOString();
  const { data: due, error } = await args.admin
    .from("workspaces")
    .select("id, owner_id, name, plan_until, plan_reminded_for, auto_renew")
    .eq("plan", "paid")
    .gt("plan_until", args.now.toISOString())
    .lte("plan_until", horizon);
  let reminded = 0;
  let reminderFailed = 0;
  if (error) console.error("[billing] reminder query failed", error.message);
  for (const w of due ?? []) {
    if (w.auto_renew === false) continue;
    if (w.plan_reminded_for && w.plan_reminded_for === w.plan_until) continue;
    const { data: owner } = await args.admin.auth.admin.getUserById(w.owner_id as string);
    const to = owner?.user?.email;
    if (!to) {
      reminderFailed++;
      continue;
    }
    const until = new Date(w.plan_until as string);
    const day = until.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    // Link thanh toán riêng cho kỳ tiếp, hết hạn đúng ngày gói hết; không tạo được (chưa có khoá PayOS...) thì dẫn về /upgrade.
    const order = await startCheckout({ admin: args.admin, workspaceId: w.id as string, userId: w.owner_id as string, origin: args.origin, expiresAt: until }).catch(() => null);
    const r = await args.sendMail(reminderMail(to, day, args.origin, order?.checkoutUrl));
    if (!r.ok) {
      // Gửi lỗi thì lượt cron sau tạo đơn mới: huỷ đơn này để không dồn đơn treo (mỗi 30 phút một đơn).
      if (order) await args.admin.from("payments").update({ status: "cancelled" }).eq("order_code", order.orderCode).eq("status", "pending");
      reminderFailed++;
      continue;
    }
    await args.admin.from("workspaces").update({ plan_reminded_for: w.plan_until }).eq("id", w.id);
    reminded++;
  }
  return { expired: typeof expiredN === "number" ? expiredN : 0, reminded, reminderFailed };
}
