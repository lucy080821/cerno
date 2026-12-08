import { z } from "@dashboard/schema";
import { PLATFORMS, PLATFORM_LABEL, POST_STATUSES, STATUS_LABEL, type AnalysisStatus, type PostItem, type PostStatus } from "@/lib/publish/types";
import type { MediaData, ToolDeps, ToolResult } from "./types";
import { fail, num } from "./util";

/**
 * Công cụ ĐỌC thư viện video và bài đăng (tính năng Đăng bài của subdomain social): bao nhiêu video, bài nào đã hẹn giờ, đã đăng, lỗi,
 * lượt xem/thích/bình luận từng bài. Thuần: dữ liệu do `deps.media` nạp (qua RLS), nên test được mà không cần DB.
 * Tên video, caption, ghi chú do người dùng nhập là DỮ LIỆU, đã cắt ngắn.
 */

export const MediaArgs = z.object({
  view: z.enum(["summary", "videos", "posts"]).default("summary"),
  platform: z.enum(PLATFORMS).optional(),
  status: z.enum(POST_STATUSES).optional(),
  /** yyyy-mm-dd, giờ Việt Nam; lọc theo ngày hẹn giờ hoặc ngày đăng. */
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  keyword: z.string().trim().max(100).optional(),
  /** view=videos: chỉ video chưa có bài nào được đăng hoặc hẹn giờ. */
  not_posted: z.boolean().optional(),
  sort: z.enum(["recent", "oldest", "views_desc", "engagement_desc"]).optional(),
  limit: z.number().int().min(1).max(30).optional(),
});
export type MediaArgs = z.infer<typeof MediaArgs>;

const VN_OFFSET_MS = 7 * 3600_000;
/** "2026-12-08 14:30" theo giờ Việt Nam. */
export const vnStamp = (iso: string | null): string | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t + VN_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
};
const vnDay = (iso: string | null): string | null => vnStamp(iso)?.slice(0, 10) ?? null;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

const engagement = (p: PostItem): number | null => {
  const s = p.stats;
  if (!s || !s.views) return null;
  return ((s.likes ?? 0) + (s.comments ?? 0) + (s.shares ?? 0)) / s.views;
};

/** Ngày dùng để lọc/sắp xếp một bài: đã đăng thì ngày đăng, chưa thì ngày hẹn. */
const postDay = (p: PostItem) => vnDay(p.publishedAt ?? p.scheduledAt);

const postRow = (p: PostItem) => ({
  video: clip(p.videoTitle, 80),
  platform: PLATFORM_LABEL[p.platform],
  account: p.accountName,
  status: STATUS_LABEL[p.status],
  scheduled_at: vnStamp(p.scheduledAt),
  published_at: vnStamp(p.publishedAt),
  title: p.title ? clip(p.title, 80) : undefined,
  caption: p.caption ? clip(p.caption, 120) : undefined,
  hashtags: p.hashtags.length || undefined,
  url: p.remoteUrl ?? undefined,
  stats: p.stats ? { views: p.stats.views ?? null, likes: p.stats.likes ?? null, comments: p.stats.comments ?? null, shares: p.stats.shares ?? null, engagement_rate_pct: num((engagement(p) ?? NaN) * 100), updated_at: vnStamp(p.statsAt) } : undefined,
  error: p.status === "failed" ? (p.lastError ? clip(p.lastError, 160) : "không rõ lỗi") : undefined,
  note: p.notice ? clip(p.notice, 160) : undefined,
});

const BUSY: PostStatus[] = ["scheduled", "publishing", "processing", "published"];

function summary(data: MediaData, now: Date) {
  const { videos, posts } = data;
  const byStatus: Record<string, number> = {};
  for (const p of posts) byStatus[STATUS_LABEL[p.status]] = (byStatus[STATUS_LABEL[p.status]] ?? 0) + 1;

  const byPlatform: Record<string, Record<string, number>> = {};
  for (const p of posts) {
    const row = (byPlatform[PLATFORM_LABEL[p.platform]] ??= { posts: 0, published: 0, scheduled: 0, failed: 0, views: 0, likes: 0, comments: 0, posts_with_stats: 0 });
    row.posts++;
    if (p.status === "published") row.published++;
    if (p.status === "scheduled") row.scheduled++;
    if (p.status === "failed") row.failed++;
    if (p.stats) {
      row.posts_with_stats++;
      row.views += p.stats.views ?? 0;
      row.likes += p.stats.likes ?? 0;
      row.comments += p.stats.comments ?? 0;
    }
  }

  const posted = new Set(posts.filter((p) => BUSY.includes(p.status)).map((p) => p.videoId));
  const notPosted = videos.filter((v) => v.status === "ready" && !posted.has(v.id));
  const nowMs = now.getTime();
  const upcoming = posts.filter((p) => p.status === "scheduled" && p.scheduledAt).sort((a, b) => Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!));
  const overdue = upcoming.filter((p) => Date.parse(p.scheduledAt!) < nowMs).length;
  const latest = posts.filter((p) => p.status === "published" && p.publishedAt).sort((a, b) => Date.parse(b.publishedAt!) - Date.parse(a.publishedAt!));

  return {
    videos: { total: videos.length, ready: videos.filter((v) => v.status === "ready").length, not_posted_anywhere: notPosted.length },
    posts_total: posts.length,
    posts_by_status: byStatus,
    posts_by_platform: byPlatform,
    scheduled_overdue: overdue || undefined,
    next_scheduled: upcoming.slice(0, 8).map(postRow),
    recent_published: latest.slice(0, 5).map(postRow),
    failed: posts.filter((p) => p.status === "failed").slice(0, 5).map(postRow),
    oldest_unposted_videos: [...notPosted].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(0, 5).map((v) => ({ title: clip(v.title, 80), uploaded_at: vnDay(v.createdAt) })),
    now_vn: vnStamp(now.toISOString()),
  };
}

function listVideos(data: MediaData, a: MediaArgs) {
  const posted = new Map<string, PostItem[]>();
  for (const p of data.posts) posted.set(p.videoId, [...(posted.get(p.videoId) ?? []), p]);
  const kw = a.keyword ? fold(a.keyword) : "";
  let rows = data.videos.filter((v) => v.status === "ready");
  if (kw) rows = rows.filter((v) => fold(`${v.title} ${v.note} ${v.tags.join(" ")}`).includes(kw));
  if (a.not_posted) rows = rows.filter((v) => !(posted.get(v.id) ?? []).some((p) => BUSY.includes(p.status)));
  if (a.from) rows = rows.filter((v) => (vnDay(v.createdAt) ?? "") >= a.from!);
  if (a.to) rows = rows.filter((v) => (vnDay(v.createdAt) ?? "") <= a.to!);
  const dir = a.sort === "oldest" ? 1 : -1;
  rows = [...rows].sort((x, y) => dir * (Date.parse(x.createdAt) - Date.parse(y.createdAt)));
  const limit = a.limit ?? 15;
  return {
    matched: rows.length,
    videos: rows.slice(0, limit).map((v) => {
      const ps = posted.get(v.id) ?? [];
      return {
        title: clip(v.title, 80),
        uploaded_at: vnDay(v.createdAt),
        duration_sec: v.durationSec === null ? null : Math.round(v.durationSec),
        orientation: v.width && v.height ? (v.height > v.width ? "dọc" : v.height < v.width ? "ngang" : "vuông") : null,
        tags: v.tags.length ? v.tags.slice(0, 8) : undefined,
        note: v.note ? clip(v.note, 100) : undefined,
        speech_read: (["done", "no_speech", "none", "running", "failed"] as AnalysisStatus[]).includes(v.analysisStatus) ? v.analysisStatus : undefined,
        posts: ps.map((p) => `${PLATFORM_LABEL[p.platform]}: ${STATUS_LABEL[p.status]}${p.scheduledAt && p.status === "scheduled" ? ` (${vnStamp(p.scheduledAt)})` : ""}`),
      };
    }),
  };
}

function listPosts(data: MediaData, a: MediaArgs) {
  const kw = a.keyword ? fold(a.keyword) : "";
  let rows = data.posts;
  if (a.platform) rows = rows.filter((p) => p.platform === a.platform);
  if (a.status) rows = rows.filter((p) => p.status === a.status);
  if (a.from) rows = rows.filter((p) => (postDay(p) ?? "") >= a.from!);
  if (a.to) rows = rows.filter((p) => (postDay(p) ?? "9999") <= a.to!);
  if (kw) rows = rows.filter((p) => fold(`${p.videoTitle} ${p.title} ${p.caption} ${p.hashtags.join(" ")}`).includes(kw));
  const t = (p: PostItem) => Date.parse(p.publishedAt ?? p.scheduledAt ?? "") || 0;
  const sort = a.sort ?? "recent";
  rows = [...rows].sort((x, y) => {
    if (sort === "oldest") return t(x) - t(y);
    if (sort === "views_desc") return (y.stats?.views ?? -1) - (x.stats?.views ?? -1);
    if (sort === "engagement_desc") return (engagement(y) ?? -1) - (engagement(x) ?? -1);
    return t(y) - t(x);
  });
  return { matched: rows.length, posts: rows.slice(0, a.limit ?? 15).map(postRow) };
}

export async function mediaLibrary(raw: unknown, deps: ToolDeps): Promise<ToolResult> {
  const a = MediaArgs.parse(raw);
  if (!deps.media) return fail("Không đọc được thư viện video lúc này.", "Không đọc được thư viện video.");
  const data = await deps.media();
  const body =
    a.view === "videos" ? listVideos(data, a)
    : a.view === "posts" ? listPosts(data, a)
    : summary(data, new Date());
  const note =
    "Số liệu bài đăng (lượt xem, thích, bình luận) do Cerno cập nhật định kỳ vài giờ một lần trong 30 ngày đầu sau khi đăng và CHƯA có cho mọi nền tảng (TikTok chưa có): ô không có số là chưa biết, không phải 0. Giờ là giờ Việt Nam.";
  const status = a.view === "videos" ? "Đang xem thư viện video…" : a.view === "posts" ? "Đang xem các bài đăng…" : "Đang tổng hợp thư viện video và lịch đăng…";
  return { ok: true, content: JSON.stringify({ ...body, note }), status };
}
