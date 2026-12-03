import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { botUsername, telegramMissing, telegramReady } from "@/lib/server/telegram/config";
import { ensureTelegramWebhook } from "@/lib/server/telegram/ensure-webhook";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { createLinkToken, LINK_TTL_MS, linkSecret } from "@/lib/server/telegram/link-token";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limited = createRateLimiter(10, 10 * 60 * 1000);

/** Kênh Telegram của CHÍNH người đang đăng nhập (RLS: chỉ thấy dòng của mình). */
export async function GET() {
  await ensureRuntimeConfig();
  void ensureTelegramWebhook();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const { data, error } = await supabase.from("notify_channels").select("kind, label, created_at").eq("kind", "telegram").maybeSingle();
  return NextResponse.json({
    configured: telegramReady(),
    missing: telegramMissing(),
    migrationNeeded: !!error,
    email: auth.user.email?.toLowerCase() ?? null,
    telegram: data ? { label: data.label as string, linkedAt: data.created_at as string } : null,
  });
}

/** Tạo link nối Telegram (mở bot, bấm Start). Mã hết hạn sau 15 phút. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  await ensureRuntimeConfig();
  void ensureTelegramWebhook();
  if (!telegramReady()) return NextResponse.json({ error: "Máy chủ chưa cấu hình bot Telegram." }, { status: 503 });
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít phút." }, { status: 429 });
  const token = createLinkToken(auth.user.id, linkSecret());
  return NextResponse.json({ url: `https://t.me/${botUsername()}?start=${token}`, expiresInMinutes: LINK_TTL_MS / 60_000 });
}

/** Ngắt kết nối Telegram của mình. */
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const { error } = await supabase.from("notify_channels").delete().eq("user_id", auth.user.id).eq("kind", "telegram");
  if (error) return NextResponse.json({ error: "Không ngắt được kết nối." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
