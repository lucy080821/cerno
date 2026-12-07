import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLATFORM_PROVIDER, coverOf, isEditable, readinessErrors, type PostDraft, type PostItem, type PostStatus } from "@/lib/publish/types";
import { checkProcessing, publishOne } from "@/lib/publish/run-due";
import type { PostRow } from "@/lib/publish/publishers/types";
import { liveRunDeps } from "./live";

const COLS =
  "id, video_id, platform, connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status, remote_url, published_at, attempts, last_error, notice, stats, stats_at, social_videos(title), oauth_connections(account_name)";

export function toItem(r: Record<string, unknown>): PostItem {
  const video = r.social_videos as { title?: string } | null;
  const conn = r.oauth_connections as { account_name?: string | null } | null;
  return {
    id: r.id as string,
    videoId: r.video_id as string,
    videoTitle: video?.title ?? "",
    platform: r.platform as PostItem["platform"],
    connectionId: (r.connection_id as string | null) ?? null,
    accountName: conn?.account_name ?? null,
    title: (r.title as string) ?? "",
    caption: (r.caption as string) ?? "",
    hashtags: (r.hashtags as string[]) ?? [],
    options: (r.options as Record<string, unknown>) ?? {},
    consentAt: (r.consent_at as string | null) ?? null,
    scheduledAt: (r.scheduled_at as string | null) ?? null,
    status: r.status as PostStatus,
    remoteUrl: (r.remote_url as string | null) ?? null,
    publishedAt: (r.published_at as string | null) ?? null,
    attempts: Number(r.attempts ?? 0),
    lastError: (r.last_error as string | null) ?? null,
    notice: (r.notice as string | null) ?? null,
    stats: (r.stats as PostItem["stats"]) ?? null,
    statsAt: (r.stats_at as string | null) ?? null,
  };
}

/** Bài đăng của workspace (qua RLS). Lọc theo khoảng giờ hẹn/đăng hoặc theo một video. */
export async function listPosts(db: SupabaseClient, workspaceId: string, q: { from?: string; to?: string; videoId?: string }) {
  let query = db.from("social_posts").select(COLS).eq("workspace_id", workspaceId);
  if (q.videoId) query = query.eq("video_id", q.videoId);
  if (q.from) query = query.or(`scheduled_at.gte.${q.from},published_at.gte.${q.from}`);
  if (q.to) query = query.or(`scheduled_at.lte.${q.to},published_at.lte.${q.to}`);
  const { data, error } = await query.order("scheduled_at", { ascending: false, nullsFirst: true }).limit(1000);
  if (error) return { error };
  return { posts: (data ?? []).map((r) => toItem(r as Record<string, unknown>)) };
}

export class PostError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/**
 * Tạo hoặc cập nhật bài cho một video (mỗi nền tảng một dòng, unique video+platform). Bài đã/đang đăng thì từ chối.
 * Hẹn giờ/đăng ngay chỉ khi đủ điều kiện (`readinessErrors`). Ghi bằng service role SAU khi tự kiểm video + tài khoản thuộc workspace.
 */
export async function upsertPosts(
  admin: SupabaseClient,
  args: { workspaceId: string; userId: string; videoId: string; drafts: PostDraft[]; now: boolean },
): Promise<string[]> {
  const { workspaceId, userId, videoId, drafts } = args;
  const { data: video } = await admin.from("social_videos").select("id, status").eq("id", videoId).eq("workspace_id", workspaceId).maybeSingle();
  if (!video) throw new PostError("Không tìm thấy video", 404);
  if (video.status !== "ready") throw new PostError("Video chưa tải xong.", 409);
  const seen = new Set<string>();
  for (const d of drafts) {
    if (seen.has(d.platform)) throw new PostError("Mỗi nền tảng chỉ một bài cho một video.");
    seen.add(d.platform);
    if (d.connectionId) {
      const { data: c } = await admin.from("oauth_connections").select("provider, status").eq("id", d.connectionId).eq("workspace_id", workspaceId).maybeSingle();
      if (!c || c.provider !== PLATFORM_PROVIDER[d.platform]) throw new PostError("Tài khoản không hợp lệ cho nền tảng này.");
      if (c.status !== "active") throw new PostError("Tài khoản đã bị thu hồi quyền, hãy kết nối lại.");
    }
    const cover = coverOf(d.options);
    if (cover?.path && !cover.path.startsWith(`${workspaceId}/covers/${videoId}-`)) throw new PostError("Ảnh bìa không hợp lệ.");
    if (args.now || d.scheduledAt) {
      const errs = readinessErrors(d);
      if (errs.length) throw new PostError(errs.join(". "));
    }
    if (!args.now && d.scheduledAt && Date.parse(d.scheduledAt) < Date.now() - 5 * 60_000) throw new PostError("Giờ đăng đã qua, hãy chọn giờ khác.");
  }

  const { data: existing } = await admin.from("social_posts").select("id, platform, status").eq("video_id", videoId);
  const byPlatform = new Map((existing ?? []).map((r) => [r.platform as string, r]));
  const ids: string[] = [];
  const nowIso = new Date().toISOString();
  for (const d of drafts) {
    const schedule = args.now ? nowIso : d.scheduledAt;
    const row = {
      connection_id: d.connectionId,
      title: d.title,
      caption: d.caption,
      hashtags: d.hashtags,
      options: d.options,
      consent_at: d.consent ? nowIso : null,
      scheduled_at: schedule,
      status: schedule ? "scheduled" : "draft",
      // Nội dung mới: đặt lại phần kết quả của lần thử trước.
      attempts: 0,
      next_attempt_at: null,
      lease_until: null,
      last_error: null,
      notice: null,
      updated_at: nowIso,
    };
    const old = byPlatform.get(d.platform);
    if (old) {
      if (!isEditable(old.status as PostStatus)) throw new PostError("Bài trên nền tảng này đang đăng hoặc đã đăng, không sửa được.", 409);
      const { error } = await admin.from("social_posts").update(row).eq("id", old.id as string);
      if (error) throw new PostError("Không lưu được bài đăng", 500);
      ids.push(old.id as string);
    } else {
      const { data, error } = await admin
        .from("social_posts")
        .insert({ ...row, workspace_id: workspaceId, video_id: videoId, created_by: userId, platform: d.platform })
        .select("id")
        .single();
      if (error || !data) throw new PostError("Không lưu được bài đăng", 500);
      ids.push(data.id as string);
    }
  }
  return ids;
}

/**
 * "Đăng ngay": nhận đúng các bài vừa tạo (chuyển scheduled → publishing, giống claim_due_posts) rồi đăng tuần tự, hỏi trạng thái
 * ngay một lần cho bài nền tảng còn xử lý. Bài cron đã nhận trước thì bỏ qua (không đăng trùng).
 */
export async function publishNow(admin: SupabaseClient, ids: string[]): Promise<void> {
  const { data } = await admin
    .from("social_posts")
    .update({ status: "publishing", lease_until: new Date(Date.now() + 20 * 60_000).toISOString(), attempts: 1, updated_at: new Date().toISOString() })
    .in("id", ids)
    .eq("status", "scheduled")
    .select("id, workspace_id, video_id, platform, connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status, publish_ref, remote_id, remote_url, attempts, created_at");
  const deps = liveRunDeps(admin, { deadline: Date.now() + 4 * 60_000 });
  for (const post of (data ?? []) as PostRow[]) {
    try {
      await publishOne(post, deps);
    } catch {
      await deps.save(post.id, { status: "failed", lease_until: null, next_attempt_at: new Date(Date.now() + 5 * 60_000).toISOString(), last_error: "Lỗi không mong muốn khi đăng, sẽ thử lại." });
    }
  }
  try {
    await new Promise((r) => setTimeout(r, 3000));
    await checkProcessing({ ...deps, listProcessing: async () => (await deps.listProcessing(50)).filter((p) => ids.includes(p.id)) });
  } catch {
    /* cron sẽ kiểm tiếp */
  }
}
