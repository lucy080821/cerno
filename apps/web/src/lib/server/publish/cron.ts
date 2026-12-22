import "server-only";
import { checkProcessing, runDuePosts, syncPostStats } from "@/lib/publish/run-due";
import { liveRunDeps } from "./live";
import { armUpcoming } from "./precise";
import { mailConfigured, sendMail } from "@/lib/server/mail";
import { siteUrl } from "@/lib/seo";
import { createAdminClient } from "@/lib/supabase/admin";
import { runMailOptions } from "./mail-options";
import { runPublishNotices } from "./notices";

/**
 * Một lượt của bộ hẹn giờ Đăng bài: đăng bài đến hạn → hỏi trạng thái bài nền tảng đang xử lý → kéo số liệu.
 * Gọi từ /api/cron/publish (mỗi 5 phút) và cuối /api/cron/reports (lưới an toàn). Chạy chồng không đăng trùng nhờ `claim_due_posts`.
 * `budgetMs`: dừng nhận việc mới sau khoảng này để route trả lời kịp trước `maxDuration`.
 */
export async function runPublishCron(budgetMs = 4 * 60_000) {
  const deps = liveRunDeps(undefined, { deadline: Date.now() + budgetMs });
  // Lưới an toàn: tiến trình vừa khởi động lại thì đặt lại hẹn cho bài sắp tới giờ.
  await armUpcoming().catch(() => 0);
  const posts = await runDuePosts(deps);
  let processing: unknown = null;
  try {
    processing = await checkProcessing(deps);
  } catch {
    processing = { error: "processing_failed" };
  }
  // Email báo bài lỗi hẳn / kết nối sắp hết hạn; chưa cấu hình gửi thư thì để nguyên hàng đợi.
  let notices: unknown = null;
  if (mailConfigured()) {
    try {
      const a = { admin: createAdminClient(), sendMail, origin: siteUrl() };
      const alerts = await runPublishNotices(a);
      notices = { alerts, options: await runMailOptions(a) };
    } catch {
      notices = { error: "notices_failed" };
    }
  }
  let stats: unknown = null;
  try {
    stats = await syncPostStats(deps);
  } catch {
    stats = { error: "stats_failed" };
  }
  return { posts, processing, notices, stats };
}
