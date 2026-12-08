import "server-only";
import { checkProcessing, runDuePosts, syncPostStats } from "@/lib/publish/run-due";
import { liveRunDeps } from "./live";
import { armUpcoming } from "./precise";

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
  let stats: unknown = null;
  try {
    stats = await syncPostStats(deps);
  } catch {
    stats = { error: "stats_failed" };
  }
  return { posts, processing, stats };
}
