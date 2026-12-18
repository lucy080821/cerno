import "server-only";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { sign } from "@/lib/billing/payos-core";

/**
 * Gọi API PayOS (chỉ server). Khoá lấy từ `app_config` hoặc biến môi trường qua ensureRuntimeConfig:
 * PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY. Thiếu khoá thì `payosConfig()` trả null và tính năng tự tắt.
 */
const API = "https://api-merchant.payos.vn";
const TIMEOUT_MS = 10_000;

export interface PayosConfig {
  clientId: string;
  apiKey: string;
  checksumKey: string;
}

export async function payosConfig(): Promise<PayosConfig | null> {
  await ensureRuntimeConfig();
  const clientId = process.env.PAYOS_CLIENT_ID ?? "";
  const apiKey = process.env.PAYOS_API_KEY ?? "";
  const checksumKey = process.env.PAYOS_CHECKSUM_KEY ?? "";
  if (!clientId || !apiKey || !checksumKey) return null;
  return { clientId, apiKey, checksumKey };
}

export interface PaymentRequest {
  orderCode: number;
  amount: number;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  /** Hạn link (giây Unix); không nằm trong chữ ký. Bỏ trống = mặc định của PayOS. */
  expiredAt?: number;
}

export class PayosError extends Error {}

/** Tạo link thanh toán PayOS cho một đơn. Trả về địa chỉ trang thanh toán. */
export async function createPaymentLink(cfg: PayosConfig, req: PaymentRequest): Promise<{ checkoutUrl: string }> {
  const body: Record<string, unknown> = { ...req };
  // Chữ ký chỉ ký các trường này (theo tài liệu PayOS), không ký mọi trường.
  const signed = { amount: req.amount, cancelUrl: req.cancelUrl, description: req.description, orderCode: req.orderCode, returnUrl: req.returnUrl };
  body.signature = sign(signed, cfg.checksumKey);
  let res: Response;
  try {
    res = await fetch(`${API}/v2/payment-requests`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-client-id": cfg.clientId, "x-api-key": cfg.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new PayosError("Không kết nối được cổng thanh toán.");
  }
  const json = (await res.json().catch(() => null)) as { code?: string; desc?: string; data?: { checkoutUrl?: string } } | null;
  if (!res.ok || json?.code !== "00" || !json.data?.checkoutUrl) {
    console.error("[payos] create link failed", res.status, json?.code, json?.desc);
    throw new PayosError("Cổng thanh toán từ chối tạo đơn, thử lại sau.");
  }
  return { checkoutUrl: json.data.checkoutUrl };
}
