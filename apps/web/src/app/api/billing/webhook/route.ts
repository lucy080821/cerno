import { NextResponse } from "next/server";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { createAdminClient } from "@/lib/supabase/admin";
import { payosConfig } from "@/lib/server/billing/payos";
import { BillingError, handleWebhook } from "@/lib/server/billing/service";
import { LARGE_BODY, readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Webhook từ PayOS (không có đăng nhập; xác thực bằng chữ ký HMAC). Sai chữ ký → 400, không ghi gì.
 * Đúng chữ ký → 200 kể cả khi đơn đã xử lý rồi, để PayOS không gửi lại mãi.
 */
export async function POST(req: Request) {
  await ensureRuntimeConfig();
  const cfg = await payosConfig();
  if (!cfg) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const body = await readJson(req, LARGE_BODY);
  if (body === null) return NextResponse.json({ error: "bad_body" }, { status: 400 });
  try {
    const r = await handleWebhook(createAdminClient(), body, cfg);
    if (!r.ok) return NextResponse.json({ error: r.reason }, { status: 400 });
    return NextResponse.json({ success: true, activated: r.activated });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ error: e.code }, { status: 500 });
    console.error("[api/billing/webhook]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "error" }, { status: 500 });
  }
}
