import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { syncDueSources } from "@/lib/google/sync";
import { syncDueOrderSheets } from "@/lib/orders/sheet-sync";
import { requestOrigin } from "@/lib/auth/public-origin";
import { liveRunDeps } from "@/lib/server/reports/live";
import { runDueReports } from "@/lib/server/reports/run-due";
import { evaluateStaleRules } from "@/lib/server/alerts/evaluate";
import { liveAlertDeps } from "@/lib/server/alerts/live";
import { purgeOldReportImages } from "@/lib/server/mail/hosted-images";
import { purgeFeedbackImages } from "@/lib/server/feedback-images";
import { purgeStaleUploads } from "@/lib/server/publish/stale-uploads";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncDueYoutube } from "@/lib/youtube/source";
import { syncDueYoutubeAnalytics } from "@/lib/youtube/analytics-sync";
import { measureDueActions } from "@/lib/server/profit-actions";
import { runBillingJobs } from "@/lib/server/billing/service";
import { sendMail } from "@/lib/server/mail";
import { checkStorageAlert } from "@/lib/server/admin/storage-alert";
import { runPublishCron } from "@/lib/server/publish/cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  // Chưa cấu hình bí mật (hoặc quá ngắn) thì từ chối hết, để không vô tình mở công khai.
  if (secret.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * Bộ hẹn giờ gọi định kỳ (vd mỗi 30 phút): gửi các báo cáo email đã đến hạn. Bảo vệ bằng `Authorization: Bearer <CRON_SECRET>`
 * (cùng khoá với /api/cron/sync). Trước khi gửi, cập nhật các nguồn Sheets đã quá chu kỳ để báo cáo dùng số mới nhất.
 * Sau cùng kiểm các luật cảnh báo "không có dữ liệu mới".
 * Chạy chồng hoặc gọi dày không gửi trùng: mỗi đăng ký được "thuê" 30 phút ngay trong DB khi nhận.
 */
async function handle(request: NextRequest) {
  await ensureRuntimeConfig();
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Chưa cấu hình CRON_SECRET trên server." }, { status: 503 });
  }
  if (!authorized(request)) return NextResponse.json({ error: "Không có quyền." }, { status: 401 });
  try {
    // Lỗi đồng bộ không được chặn việc gửi báo cáo (báo cáo vẫn dùng dữ liệu đã có).
    let sync: unknown = null;
    try {
      sync = await syncDueSources();
    } catch {
      sync = { error: "sync_failed" };
    }
    // Sheet đơn hàng cũng được đọc lại trước khi gửi báo cáo để số liệu mới nhất.
    try {
      await syncDueOrderSheets();
    } catch {
      /* bỏ qua: báo cáo vẫn dùng dữ liệu đã có */
    }
    // Kênh YouTube (công khai + Analytics) cũng đọc lại trước khi gửi: Hostinger chỉ gọi route này, nên nếu thiếu thì nguồn YouTube
    // không bao giờ tự cập nhật và cảnh báo dựa trên nó không được kiểm. Mỗi lần đồng bộ xong sẽ tự chạy cảnh báo của nguồn đó.
    let youtube: unknown = null;
    try {
      youtube = {
        public: await syncDueYoutube(createAdminClient()),
        analytics: await syncDueYoutubeAnalytics(createAdminClient()),
      };
    } catch (e) {
      youtube = { error: e instanceof Error ? e.message : "youtube_failed" };
    }
    const origin = requestOrigin(request);
    const summary = await runDueReports(liveRunDeps(origin));
    // Luật "không có dữ liệu mới trong X giờ" kiểm theo giờ, không cần dữ liệu đổi (lỗi không chặn phần còn lại).
    let stale: unknown = null;
    try {
      const r = await evaluateStaleRules(liveAlertDeps(origin));
      stale = { evaluated: r.evaluated, notified: r.notified, errors: r.errors };
    } catch {
      stale = { error: "stale_failed" };
    }
    // Dọn ảnh biểu đồ cũ trong email (làm hết sức, không ảnh hưởng kết quả).
    let purged = 0;
    try {
      purged = await purgeOldReportImages(createAdminClient());
    } catch {
      /* bỏ qua */
    }
    // Đo kết quả các việc đã làm đến hạn (so lãi trước/sau; làm hết sức, không ảnh hưởng kết quả).
    let actions: unknown = null;
    try {
      actions = await measureDueActions(createAdminClient());
    } catch {
      actions = { error: "actions_failed" };
    }
    // Gói trả phí: hạ gói đã hết hạn, nhắc gia hạn trước khi hết hạn (làm hết sức, không ảnh hưởng báo cáo).
    let billing: unknown = null;
    try {
      billing = await runBillingJobs({ admin: createAdminClient(), now: new Date(), sendMail, origin: requestOrigin(request) });
    } catch {
      billing = { error: "billing_failed" };
    }
    // Dọn lượt tải video/ảnh bỏ dở quá 24 giờ (làm hết sức).
    let staleUploads = 0;
    try {
      staleUploads = await purgeStaleUploads(createAdminClient(), new Date());
    } catch {
      /* lần sau thử lại */
    }
    // Xoá ảnh đính kèm góp ý quá 180 ngày (làm hết sức).
    await purgeFeedbackImages(createAdminClient(), new Date()).catch(() => 0);
    // Email báo admin khi kho media qua mốc 70 GB, 90 GB (làm hết sức).
    await checkStorageAlert(createAdminClient(), sendMail).catch((e) => console.warn("[storage-alert]", e instanceof Error ? e.message : "error"));
    // Đăng bài hẹn giờ (lưới an toàn nếu cron 5 phút /api/cron/publish bị tắt; chạy chồng không đăng trùng).
    let publish: unknown = null;
    try {
      publish = await runPublishCron(60_000);
    } catch {
      publish = { error: "publish_failed" };
    }
    return NextResponse.json({ ...summary, sync, youtube, stale, purgedImages: purged, staleUploads, actions, billing, publish });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Lỗi" }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle; // một số dịch vụ hẹn giờ chỉ gọi được GET
