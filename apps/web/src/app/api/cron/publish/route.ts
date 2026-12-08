import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/server/cron-auth";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { runPublishCron } from "@/lib/server/publish/cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Bộ hẹn giờ của tính năng Đăng bài. Đặt cron Hostinger gọi mỗi 5 phút:
 *   curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://cerno.cloud/api/cron/publish
 * Giờ đăng chính xác do bộ canh giờ trong tiến trình (`lib/server/publish/precise.ts`) lo; cron là lưới an toàn (lệch tối đa ~5 phút nếu
 * tiến trình vừa khởi động lại).
 */
async function handle(request: NextRequest) {
  await ensureRuntimeConfig();
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "Chưa cấu hình CRON_SECRET trên server." }, { status: 503 });
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Không có quyền." }, { status: 401 });
  try {
    return NextResponse.json(await runPublishCron());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Lỗi" }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
