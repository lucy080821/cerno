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
 * Giờ đăng thực tế lệch tối đa ~5 phút so với giờ hẹn.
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
