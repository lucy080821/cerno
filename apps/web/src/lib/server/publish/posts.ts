import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLATFORM_MEDIA, PLATFORM_NAME, PLATFORM_PROVIDER, type MediaKind, carouselOf, coverOf, isEditable, nativeScheduleAt, readinessErrors, type PostDraft, type PostItem, type PostStatus } from "@/lib/publish/types";
import { checkProcessing, publishOne, remoteAction } from "@/lib/publish/run-due";
import type { PostRow } from "@/lib/publish/publishers/types";
import { liveRunDeps } from "./live";
import { setYoutubeThumbnail } from "@/lib/publish/publishers/youtube";
import { armUpcoming } from "./precise";
import { platformViolation, startOfDayVn } from "@/lib/plan";
import { planForWorkspace } from "@/lib/server/plan";
import { checkPostsRoom } from "@/lib/server/publish/quota";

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
  constructor(message: string, readonly status = 400, readonly code?: "plan_limit") {
    super(message);
  }
}

/**
 * Tạo hoặc cập nhật bài cho một video (mỗi nền tảng một dòng, unique video+platform). Bài đã/đang đăng thì từ chối.
 * Hẹn giờ/đăng ngay chỉ khi đủ điều kiện (`readinessErrors`). Ghi bằng service role SAU khi tự kiểm video + tài khoản thuộc workspace.
 */
export async function upsertPosts(
  admin: SupabaseClient,
  args: { workspaceId: string; userId: string; videoId: string; drafts: PostDraft[]; now: boolean; /** Gửi khách duyệt: kiểm như lên lịch nhưng giữ ở nháp, cron không đăng. */ review?: boolean },
): Promise<string[]> {
  const { workspaceId, userId, videoId, drafts } = args;
  let vres = await admin.from("social_videos").select("id, status, kind").eq("id", videoId).eq("workspace_id", workspaceId).maybeSingle();
  if (vres.error?.code === "42703") vres = await admin.from("social_videos").select("id, status").eq("id", videoId).eq("workspace_id", workspaceId).maybeSingle();
  const video = vres.data as { id: string; status: string; kind?: string } | null;
  if (!video) throw new PostError("Không tìm thấy video", 404);
  const kind: MediaKind = video.kind === "image" ? "image" : "video";
  if (video.status !== "ready") throw new PostError(kind === "image" ? "Ảnh chưa tải xong." : "Video chưa tải xong.", 409);
  const seen = new Set<string>();
  const plan = await planForWorkspace(workspaceId);
  for (const d of drafts) {
    if (args.now || d.scheduledAt) {
      const pv = platformViolation(plan, PLATFORM_PROVIDER[d.platform]);
      if (pv) throw new PostError(pv.message, 403, "plan_limit");
    }
    if (seen.has(d.platform)) throw new PostError("Mỗi nền tảng chỉ một bài cho một video.");
    seen.add(d.platform);
    if (!PLATFORM_MEDIA[d.platform].includes(kind)) throw new PostError(kind === "image" ? `${PLATFORM_NAME[d.platform]} không nhận đăng ảnh qua API` : `${PLATFORM_NAME[d.platform]} không nhận đăng video qua API`);
    if (d.connectionId) {
      const { data: c } = await admin.from("oauth_connections").select("provider, status").eq("id", d.connectionId).eq("workspace_id", workspaceId).maybeSingle();
      if (!c || c.provider !== PLATFORM_PROVIDER[d.platform]) throw new PostError("Tài khoản không hợp lệ cho nền tảng này.");
      if (c.status !== "active") throw new PostError("Tài khoản đã bị thu hồi quyền, hãy kết nối lại.");
    }
    const cover = coverOf(d.options);
    if (cover?.path && !cover.path.startsWith(`${workspaceId}/covers/${videoId}-`)) throw new PostError("Ảnh bìa không hợp lệ.");
    const extras = carouselOf(d.options);
    if (extras.length) {
      if (extras.includes(videoId)) throw new PostError("Ảnh chính đã nằm trong carousel, hãy bỏ trùng.");
      const { data: imgs } = await admin.from("social_videos").select("id").in("id", extras).eq("workspace_id", workspaceId).eq("kind", "image").eq("status", "ready");
      if ((imgs?.length ?? 0) !== extras.length) throw new PostError("Có ảnh trong carousel không tồn tại hoặc chưa tải xong.");
    }
    if (args.now || d.scheduledAt) {
      const errs = readinessErrors(d, kind);
      if (errs.length) throw new PostError(errs.join(". "));
    }
    if (!args.now && d.scheduledAt && Date.parse(d.scheduledAt) < Date.now() - 5 * 60_000) throw new PostError("Giờ đăng đã qua, hãy chọn giờ khác.");
  }

  // Hạn mức bài/ngày: đếm theo từng ngày VN mà các bài lần này rơi vào.
  const perDay = new Map<string, { at: Date; n: number }>();
  for (const d of drafts) {
    const at = args.now ? new Date() : d.scheduledAt ? new Date(d.scheduledAt) : null;
    if (!at) continue;
    const k = startOfDayVn(at);
    perDay.set(k, { at, n: (perDay.get(k)?.n ?? 0) + 1 });
  }
  for (const { at, n } of perDay.values()) {
    const v = await checkPostsRoom(admin, workspaceId, at, n, videoId);
    if (v) throw new PostError(v.message, 403, "plan_limit");
  }

  const { data: existing } = await admin.from("social_posts").select(`${ROW_COLS}`).eq("video_id", videoId);
  const byPlatform = new Map((existing ?? []).map((r) => [r.platform as string, r as unknown as PostRow]));
  const ids: string[] = [];
  const nowIso = new Date().toISOString();
  const deps = liveRunDeps(admin);
  const cleared = new Set<string>();
  for (const d of drafts) {
    const schedule = args.now ? nowIso : d.scheduledAt;
    const prev = byPlatform.get(d.platform);
    // Bài đã tải lên và hẹn giờ trên nền tảng: nội dung không đổi thì giữ video đó (chỉ đổi giờ nếu cần), đổi nội dung thì xoá bản đã hẹn trước.
    if (prev && prev.status === "scheduled" && prev.publish_ref) {
      const sameContent = !args.now && !args.review && !!schedule && sameDraft(prev, d);
      if (sameContent) {
        const at = Date.parse(schedule!);
        if (at !== Date.parse(prev.scheduled_at ?? "")) {
          const err = await remoteAction(prev, deps, { kind: "reschedule", at, post: prev });
          if (err) throw new PostError(err, 409);
          await admin.from("social_posts").update({ scheduled_at: new Date(at).toISOString(), updated_at: nowIso }).eq("id", prev.id);
        }
        // Lưu lại bài YouTube đã hẹn: đặt lại ảnh bìa (bản đặt lúc video còn xử lý có thể đã bị YouTube thay bằng ảnh tự động).
        if (prev.platform === "youtube") await reapplyYoutubeCover(admin, prev, deps);
        ids.push(prev.id);
        continue;
      }
      const err = await remoteAction(prev, deps, { kind: "remove" });
      if (err) throw new PostError(`${err} Sau đó hãy lưu lại.`, 409);
      cleared.add(prev.id);
    }
    const row = {
      connection_id: d.connectionId,
      title: d.title,
      caption: d.caption,
      hashtags: d.hashtags,
      options: d.options,
      consent_at: d.consent ? nowIso : null,
      scheduled_at: schedule,
      status: schedule && !args.review ? "scheduled" : "draft",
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
      const { error } = await admin
        .from("social_posts")
        .update(cleared.has(old.id) ? { ...row, publish_ref: null, remote_id: null, remote_url: null } : row)
        .eq("id", old.id as string);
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

async function reapplyYoutubeCover(admin: SupabaseClient, post: PostRow, deps: ReturnType<typeof liveRunDeps>) {
  const path = coverOf(post.options)?.path;
  if (!path || !post.publish_ref || !post.connection_id || !deps.cover) return;
  try {
    const bytes = await deps.cover(path);
    if (!bytes) return;
    const token = await deps.token(post.connection_id);
    const note = await setYoutubeThumbnail(post.publish_ref, bytes, token, fetch);
    await admin.from("social_posts").update({ notice: note }).eq("id", post.id);
  } catch {
    /* giữ nguyên, không chặn việc lưu */
  }
}

const ROW_COLS =
  "id, workspace_id, video_id, platform, connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status, publish_ref, remote_id, remote_url, attempts, created_at";

/** Nội dung bài (trừ giờ) giống bản đang hẹn trên nền tảng. */
function sameDraft(prev: PostRow, d: PostDraft): boolean {
  const norm = (v: unknown) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  return (
    prev.connection_id === d.connectionId &&
    prev.title === d.title &&
    prev.caption === d.caption &&
    norm(prev.hashtags) === norm(d.hashtags) &&
    norm(prev.options ?? {}) === norm(d.options ?? {})
  );
}

/**
 * Hẹn giờ có sẵn của nền tảng: với bài YouTube/Facebook vừa lên lịch (đủ xa giờ đăng), tải video lên NGAY và nhờ nền tảng tự công khai
 * đúng giờ, nên bài hiện trong YouTube Studio / Meta Business Suite. Nhận bài bằng cách chuyển scheduled → publishing với thuê tới đúng
 * giờ hẹn (cron không nhận bài này sớm hơn). Không hẹn được thì bài quay về "scheduled" và Cerno tự đăng lúc tới giờ.
 */
export async function scheduleNative(admin: SupabaseClient, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { data } = await admin.from("social_posts").select(ROW_COLS).in("id", ids).eq("status", "scheduled").is("publish_ref", null);
  // Bài ảnh không hẹn giờ trên nền tảng (Cerno tự đăng lúc tới giờ).
  const vids = [...new Set((data ?? []).map((r) => r.video_id as string))];
  const kinds = vids.length ? await admin.from("social_videos").select("id, kind").in("id", vids) : null;
  const images = new Set(((kinds?.error ? [] : kinds?.data) ?? []).filter((v) => v.kind === "image").map((v) => v.id as string));
  const now = Date.now();
  const deps = liveRunDeps(admin, { deadline: now + 4 * 60_000 });
  for (const row of (data ?? []) as PostRow[]) {
    if (images.has(row.video_id)) continue;
    const at = nativeScheduleAt(row.platform, row.options, row.scheduled_at, now);
    if (!at || !deps.publishers[row.platform]?.reschedule) continue;
    const { data: claimed } = await admin
      .from("social_posts")
      .update({ status: "publishing", lease_until: new Date(at).toISOString(), attempts: 1, updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("status", "scheduled")
      .is("publish_ref", null)
      .select(ROW_COLS);
    const post = (claimed?.[0] as PostRow | undefined) ?? null;
    if (!post) continue;
    try {
      await publishOne(post, deps, { scheduleAt: at });
    } catch {
      await deps.save(post.id, {
        status: "scheduled",
        lease_until: null,
        attempts: 0,
        notice: "Chưa hẹn giờ được trên nền tảng. Cerno sẽ tự đăng lúc tới giờ.",
      });
    }
  }
}

/** Đổi giờ bài đã hẹn. Bài đã hẹn trên nền tảng thì đổi ở nền tảng trước; bài chưa hẹn thì thử hẹn trên nền tảng. Trả câu lỗi hoặc null. */
export async function reschedulePost(admin: SupabaseClient, workspaceId: string, id: string, at: string): Promise<{ error: string; status: number } | null> {
  const { data } = await admin.from("social_posts").select(ROW_COLS).eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  const post = data as PostRow | null;
  if (!post) return { error: "Không tìm thấy bài đăng", status: 404 };
  if (post.status !== "scheduled") return { error: "Chỉ đổi giờ được bài đang hẹn giờ.", status: 409 };
  if (post.publish_ref) {
    const ms = Date.parse(at);
    const w = nativeScheduleAt(post.platform, post.options, at, Date.now());
    if (!w) return { error: "Giờ này quá gần hoặc quá xa để hẹn trên nền tảng. Hãy chọn giờ khác, hoặc huỷ bài rồi lên lịch lại.", status: 400 };
    const err = await remoteAction(post, liveRunDeps(admin), { kind: "reschedule", at: ms, post });
    if (err) return { error: err, status: 409 };
  }
  const { error } = await admin.from("social_posts").update({ scheduled_at: at, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "scheduled");
  if (error) return { error: "Không lưu được", status: 500 };
  if (!post.publish_ref) await scheduleNative(admin, [id]);
  await armUpcoming(admin).catch(() => 0);
  return null;
}

/** Huỷ bài chưa đăng. Bài đã hẹn trên nền tảng thì xoá video đó trước; xoá không được vẫn huỷ trong Cerno và trả lời nhắc. */
export async function cancelPost(admin: SupabaseClient, workspaceId: string, id: string): Promise<{ ok: boolean; warning?: string | null }> {
  const { data } = await admin.from("social_posts").select(ROW_COLS).eq("id", id).eq("workspace_id", workspaceId).in("status", ["draft", "scheduled", "failed"]).maybeSingle();
  const post = data as PostRow | null;
  if (!post) return { ok: false };
  const warning = post.status === "scheduled" && post.publish_ref ? await remoteAction(post, liveRunDeps(admin), { kind: "remove" }) : null;
  const { data: done } = await admin
    .from("social_posts")
    .update({
      status: "canceled",
      next_attempt_at: null,
      lease_until: null,
      ...(post.status === "scheduled" && post.publish_ref ? { publish_ref: null, remote_id: null, remote_url: null } : {}),
      ...(warning ? { notice: warning } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", ["draft", "scheduled", "failed"])
    .select("id");
  return { ok: !!done?.length, warning };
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
