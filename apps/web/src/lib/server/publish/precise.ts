import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkProcessing, publishOne } from "@/lib/publish/run-due";
import type { PostRow } from "@/lib/publish/publishers/types";
import { LOOKAHEAD_MS, planTimers, type UpcomingPost } from "@/lib/publish/precise";
import type { Platform } from "@/lib/publish/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { liveRunDeps } from "./live";

/**
 * Bộ canh giờ trong tiến trình Node (xem `lib/publish/precise.ts`). Quét mỗi phút + mỗi lần cron/lưu bài gọi `armUpcoming`.
 * An toàn khi chạy chồng với cron hoặc nhiều tiến trình: bài chỉ được nhận bằng câu UPDATE có điều kiện (scheduled → publishing),
 * ai nhận trước thì người kia bỏ qua. Tiến trình khởi động lại thì hẹn mất, cron 5 phút vẫn đăng (chỉ lệch giờ hơn).
 */
const ROW_COLS =
  "id, workspace_id, video_id, platform, connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status, publish_ref, remote_id, remote_url, attempts, created_at";

const g = globalThis as unknown as { __cernoPublishTimers?: Map<string, ReturnType<typeof setTimeout>>; __cernoPublishTicker?: ReturnType<typeof setInterval> };
const timers = (g.__cernoPublishTimers ??= new Map());

export async function armUpcoming(admin: SupabaseClient = createAdminClient()): Promise<number> {
  const now = Date.now();
  const toPost = (r: Record<string, unknown>, native: boolean): UpcomingPost => {
    const v = (r.social_videos as { size_bytes?: number | null; subtitled_size?: number | null } | null) ?? null;
    const sub = (r.options as Record<string, unknown> | null)?.useSubtitled === true;
    return { id: r.id as string, platform: r.platform as Platform, scheduledAt: r.scheduled_at as string, sizeBytes: (sub ? v?.subtitled_size : v?.size_bytes) ?? null, native };
  };
  const base = () =>
    admin
      .from("social_posts")
      .select("id, platform, scheduled_at, social_videos(size_bytes, subtitled_size), options")
      .eq("status", "scheduled")
      .lte("scheduled_at", new Date(now + LOOKAHEAD_MS + 2 * 60_000).toISOString())
      .limit(50);
  // Bài Cerno tự đăng (chưa có phiên trên nền tảng) và bài đã hẹn sẵn trên YouTube/Facebook (chỉ cần kiểm tra ngay sau giờ hẹn).
  const [own, native] = await Promise.all([
    base().is("publish_ref", null).gte("scheduled_at", new Date(now - 60_000).toISOString()),
    base().not("publish_ref", "is", null).gte("scheduled_at", new Date(now - 10 * 60_000).toISOString()),
  ]);
  if (own.error && native.error) return 0;
  const posts: UpcomingPost[] = [
    ...(own.data ?? []).map((r) => toPost(r as Record<string, unknown>, false)),
    ...(native.data ?? []).map((r) => toPost(r as Record<string, unknown>, true)),
  ];
  const plan = planTimers(posts, now, new Set(timers.keys()));
  for (const t of plan) {
    const h = setTimeout(() => {
      void fire(t.id, t.key).finally(() => timers.delete(t.key));
    }, Math.max(0, t.fireAt - Date.now()));
    timers.set(t.key, h);
  }
  return plan.length;
}

/** Hỏi trạng thái đúng MỘT bài đang xử lý, bỏ qua `next_attempt_at` (danh sách chung của cron chỉ lấy bài tới hạn hỏi lại). */
async function listOne(admin: SupabaseClient, id: string): Promise<PostRow[]> {
  const { data } = await admin.from("social_posts").select(ROW_COLS).eq("id", id).eq("status", "processing");
  return (data ?? []) as PostRow[];
}

async function fire(id: string, key: string) {
  const admin = createAdminClient();
  const at = Number(key.split("|")[1]);
  // Nhận đúng bài này nếu vẫn hẹn ĐÚNG giờ đã tính (người dùng có thể vừa đổi giờ/huỷ) và chưa ai nhận.
  // Bài đã hẹn sẵn trên nền tảng có `publish_ref`: publishOne chỉ hỏi trạng thái, không tải lên lại.
  const { data } = await admin
    .from("social_posts")
    .update({ status: "publishing", lease_until: new Date(Date.now() + 20 * 60_000).toISOString(), attempts: 1, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "scheduled")
    .eq("scheduled_at", new Date(at).toISOString())
    .select(ROW_COLS);
  const post = (data?.[0] as PostRow | undefined) ?? null;
  if (!post) return;
  const deps = liveRunDeps(admin);
  try {
    await publishOne(post, deps);
  } catch {
    await deps.save(post.id, { status: "failed", lease_until: null, next_attempt_at: new Date(Date.now() + 5 * 60_000).toISOString(), last_error: "Lỗi không mong muốn khi đăng, sẽ thử lại." });
    return;
  }
  // Nền tảng còn xử lý (TikTok, Facebook, YouTube vừa tới giờ công khai): hỏi lại vài lần để trạng thái trong Cerno cập nhật sớm.
  for (const wait of [10_000, 20_000, 30_000, 60_000, 60_000]) {
    await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await checkProcessing({ ...deps, listProcessing: async () => listOne(admin, post.id) });
      if (!r.checked) break;
    } catch {
      break;
    }
  }
}

/** Bật vòng quét mỗi phút (gọi một lần khi máy chủ khởi động). */
export function startPublishTicker() {
  if (g.__cernoPublishTicker) return;
  const tick = () => void armUpcoming().catch(() => undefined);
  g.__cernoPublishTicker = setInterval(tick, 60_000);
  g.__cernoPublishTicker.unref?.();
  setTimeout(tick, 5_000).unref?.();
}
