import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REVIEW_DAYS, reviewState, type ReviewInfo, type ReviewRow, type ReviewState } from "@/lib/publish/review";
import { carouselOf, composeCaption, coverOf, isStory, platformLabel, type MediaKind, type Platform, type PostDraft } from "@/lib/publish/types";
import { PostError, scheduleNative, upsertPosts } from "./posts";
import { armUpcoming } from "./precise";
import { signedUrl, videoViewUrl } from "./storage";

const COLS = "id, workspace_id, video_id, created_by, post_ids, content_hash, status, comment, schedule_error, expires_at, revoked_at";
type Row = ReviewRow & { id: string; workspace_id: string; video_id: string; created_by: string | null; post_ids: string[]; comment: string | null; schedule_error: string | null };

interface Post {
  id: string;
  platform: Platform;
  connection_id: string | null;
  title: string;
  caption: string;
  hashtags: string[];
  options: Record<string, unknown>;
  consent_at: string | null;
  scheduled_at: string | null;
  status: string;
  oauth_connections: { account_name: string | null } | null;
}
interface Media {
  id: string;
  kind: MediaKind;
  storage_path: string;
  size_bytes: number | null;
  thumbnail_path: string | null;
  subtitled_path: string | null;
  subtitled_size: number | null;
  width: number | null;
  height: number | null;
  duration_sec: number | null;
}

/** Đúng những gì sẽ đăng (bài + file) và dấu vân tay của chúng. null = thiếu bài hoặc video. */
async function loadContent(admin: SupabaseClient, workspaceId: string, videoId: string, postIds: string[]) {
  const [p, v] = await Promise.all([
    admin.from("social_posts").select("id, platform, connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status, oauth_connections(account_name)").eq("workspace_id", workspaceId).eq("video_id", videoId).in("id", postIds).order("platform"),
    admin.from("social_videos").select("id, kind, storage_path, size_bytes, thumbnail_path, subtitled_path, subtitled_size, width, height, duration_sec").eq("workspace_id", workspaceId).eq("id", videoId).maybeSingle(),
  ]);
  if (p.error || v.error) throw new Error((p.error ?? v.error)!.message);
  const posts = (p.data ?? []) as unknown as Post[];
  const video = v.data as Media | null;
  if (!video || !posts.length || posts.length !== postIds.length) return null;
  const extraIds = [...new Set(posts.flatMap((x) => carouselOf(x.options)))];
  const imgs = extraIds.length ? await admin.from("social_videos").select("id, storage_path").eq("workspace_id", workspaceId).in("id", extraIds) : null;
  if (imgs?.error) throw new Error(imgs.error.message);
  const paths = new Map((imgs?.data ?? []).map((r) => [r.id as string, r.storage_path as string]));
  const extra = extraIds.map((id) => paths.get(id) ?? "");
  const hash = createHash("sha256")
    .update(JSON.stringify([posts.map((x) => [x.id, x.connection_id, x.title, x.caption, x.hashtags, x.options, Date.parse(x.scheduled_at ?? "")]), video.storage_path, video.subtitled_size, extra]))
    .digest("hex");
  return { posts, video, extra: extra.filter(Boolean), hash };
}

const stateOf = (r: Row, c: Awaited<ReturnType<typeof loadContent>>) => reviewState(r, c?.hash ?? null, !!c?.posts.every((p) => p.status === "draft"));

/** Lần gửi duyệt mới nhất của một video. */
export async function latestReview(admin: SupabaseClient, workspaceId: string, videoId: string): Promise<{ review: ReviewInfo | null } | { error: { code?: string; message?: string } }> {
  const { data, error } = await admin.from("post_reviews").select(COLS).eq("workspace_id", workspaceId).eq("video_id", videoId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return { error };
  if (!data) return { review: null };
  const r = data as Row;
  const state = stateOf(r, await loadContent(admin, workspaceId, videoId, r.post_ids));
  return { review: { id: r.id, state, comment: r.comment, scheduleError: r.schedule_error, expiresAt: r.expires_at } };
}

/** Lưu bài thành nháp có giờ hẹn (chưa đăng cho tới khi khách duyệt) rồi mở link mới; link cũ của video này bị thu hồi. */
export async function createReview(admin: SupabaseClient, a: { workspaceId: string; userId: string; videoId: string; drafts: PostDraft[] }): Promise<void> {
  if (a.drafts.some((d) => !d.scheduledAt)) throw new PostError("Chọn giờ đăng.");
  const ids = await upsertPosts(admin, { ...a, now: false, review: true });
  const content = await loadContent(admin, a.workspaceId, a.videoId, ids);
  if (!content) throw new PostError("Không lưu được bài đăng", 500);
  await admin.from("post_reviews").update({ revoked_at: new Date().toISOString() }).eq("workspace_id", a.workspaceId).eq("video_id", a.videoId).is("revoked_at", null);
  const { error } = await admin.from("post_reviews").insert({
    workspace_id: a.workspaceId,
    video_id: a.videoId,
    created_by: a.userId,
    post_ids: ids,
    content_hash: content.hash,
    expires_at: new Date(Date.now() + REVIEW_DAYS * 86_400_000).toISOString(),
  });
  if (error) throw new PostError("Không tạo được link duyệt", 500);
}

export interface PublicReview {
  state: ReviewState;
  hash: string;
  workspace: string;
  kind: MediaKind;
  comment: string | null;
  /** Mỗi bản file khác nhau một mục (bản gốc, bản có phụ đề). */
  media: { url: string; subtitled: boolean }[];
  poster: string | null;
  extra: string[];
  posts: { id: string; label: string; platform: Platform; account: string | null; title: string; text: string; story: boolean; cover: string | null; at: string }[];
}

const VIEW_SECONDS = 6 * 3600;

/** Dữ liệu trang công khai. Link hết hiệu lực thì chỉ trả trạng thái, KHÔNG trả nội dung bài. */
export async function publicReview(admin: SupabaseClient, id: string): Promise<{ state: Exclude<ReviewState, "pending" | "approved" | "changes"> } | PublicReview | null> {
  const { data, error } = await admin.from("post_reviews").select(`${COLS}, workspaces(name)`).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const r = data as unknown as Row & { workspaces: { name: string } | null };
  const c = await loadContent(admin, r.workspace_id, r.video_id, r.post_ids);
  const state = stateOf(r, c);
  if (!c || state === "stale" || state === "expired" || state === "revoked") return { state: state as "stale" };
  const v = c.video;
  const sub = (p: Post) => v.kind === "video" && p.options.useSubtitled === true;
  const variants = [...new Set(c.posts.map(sub))];
  const urls = await Promise.all(variants.map((s) => (v.kind === "image" ? signedUrl(admin, v.storage_path, VIEW_SECONDS) : s ? signedUrl(admin, v.subtitled_path, VIEW_SECONDS) : videoViewUrl(admin, v.storage_path, v.size_bytes))));
  return {
    state,
    hash: c.hash,
    workspace: r.workspaces?.name ?? "",
    kind: v.kind,
    comment: r.comment,
    media: urls.flatMap((url, i) => (url ? [{ url, subtitled: variants[i]! }] : [])),
    poster: await signedUrl(admin, v.thumbnail_path, VIEW_SECONDS),
    extra: (await Promise.all(c.extra.map((p) => signedUrl(admin, p, VIEW_SECONDS)))).filter((u): u is string => !!u),
    posts: await Promise.all(
      c.posts.map(async (p) => ({
        id: p.id,
        label: platformLabel(p.platform, v.kind, { durationSec: v.duration_sec, width: v.width, height: v.height }),
        platform: p.platform,
        account: p.oauth_connections?.account_name ?? null,
        title: p.title,
        text: isStory(p.options) ? "" : composeCaption(p.caption, p.hashtags),
        story: isStory(p.options),
        cover: await signedUrl(admin, coverOf(p.options)?.path, VIEW_SECONDS),
        at: p.scheduled_at!,
      })),
    ),
  };
}

/**
 * Khách quyết định. `hash` là bản họ đang xem: người dùng vừa sửa bài thì từ chối. Duyệt = lên lịch lại qua `upsertPosts` nên mọi điều kiện
 * (gói, tài khoản, giờ còn ở tương lai, số bài/ngày) được kiểm như bấm Lên lịch; không lên lịch được thì ghi lý do cho người dùng.
 * Trả mã bài đã lên lịch để gọi `finishApproval` sau khi đã trả lời khách (tải video lên nền tảng có thể mất vài phút).
 */
export async function decideReview(admin: SupabaseClient, id: string, d: { decision: "approve" | "changes"; comment: string; hash: string }): Promise<{ state: ReviewState | null; ids: string[]; done: boolean }> {
  const { data, error } = await admin.from("post_reviews").select(COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { state: null, ids: [], done: false };
  const r = data as Row;
  const c = await loadContent(admin, r.workspace_id, r.video_id, r.post_ids);
  const state = stateOf(r, c);
  if (state !== "pending" || !c) return { state, ids: [], done: false };
  if (d.hash !== c.hash) return { state: "stale", ids: [], done: false };
  const status = d.decision === "approve" ? ("approved" as const) : ("changes" as const);
  const { data: won, error: writeError } = await admin
    .from("post_reviews")
    .update({ status, comment: d.comment || null, decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending")
    .is("revoked_at", null)
    .select("id");
  if (writeError) throw new Error(writeError.message);
  if (!won?.length) return { state: "stale", ids: [], done: false };
  if (status === "changes") return { state: status, ids: [], done: true };
  try {
    const drafts = c.posts.map((p): PostDraft => ({ platform: p.platform, connectionId: p.connection_id, title: p.title, caption: p.caption, hashtags: p.hashtags, options: p.options, scheduledAt: p.scheduled_at, consent: !!p.consent_at }));
    const ids = await upsertPosts(admin, { workspaceId: r.workspace_id, userId: r.created_by ?? "", videoId: r.video_id, drafts, now: false });
    return { state: status, ids, done: true };
  } catch (e) {
    if (!(e instanceof PostError)) console.error("[review]", e instanceof Error ? e.message : e);
    await admin.from("post_reviews").update({ schedule_error: e instanceof PostError ? e.message : "Không lưu được bài đăng" }).eq("id", id);
    return { state: status, ids: [], done: true };
  }
}

/** Như bấm Lên lịch: hẹn sẵn trên YouTube/Facebook và canh giờ cho bài sắp tới. */
export async function finishApproval(admin: SupabaseClient, ids: string[]): Promise<void> {
  await scheduleNative(admin, ids);
  await armUpcoming(admin).catch(() => 0);
}
