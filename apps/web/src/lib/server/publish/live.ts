import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccessToken } from "@/lib/oauth/store";
import { facebookPublisher } from "@/lib/publish/publishers/facebook";
import { tiktokPublisher } from "@/lib/publish/publishers/tiktok";
import { youtubePublisher } from "@/lib/publish/publishers/youtube";
import { linkedinPublisher } from "@/lib/publish/publishers/linkedin";
import { instagramPublisher } from "@/lib/publish/publishers/instagram";
import { mediaSecret, mediaUrl } from "@/lib/publish/media-token";
import type { PostRow, VideoRow, VideoSource } from "@/lib/publish/publishers/types";
import type { RunDeps } from "@/lib/publish/run-due";
import { createAdminClient } from "@/lib/supabase/admin";
import { COVER_MAX_BYTES } from "@/lib/publish/types";
import { isMultipart } from "@/lib/publish/parts";
import { readCover, storedReader } from "./storage";

export const PUBLISHERS = { facebook: facebookPublisher, youtube: youtubePublisher, tiktok: tiktokPublisher, instagram: instagramPublisher, linkedin: linkedinPublisher };

const POST_COLS =
  "id, workspace_id, video_id, platform, connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status, publish_ref, remote_id, remote_url, attempts, created_at, published_at, stats_at";

/**
 * Nguồn file: link có chữ ký 1 giờ (Facebook, Instagram tự tải) + đọc theo khoảng byte (YouTube/TikTok/LinkedIn gửi từng đoạn).
 * Video lưu nhiều phần (`lib/publish/parts.ts`) không có một link Storage duy nhất: link cho Facebook là proxy trên tên miền Cerno.
 */
export function storageSource(admin: SupabaseClient, video: VideoRow, opts: { subtitled?: boolean } = {}): VideoSource | null {
  const path = opts.subtitled ? video.subtitled_path : video.storage_path;
  const bytes = opts.subtitled ? video.subtitled_size : video.size_bytes;
  if (!path || !bytes) return null;
  const size = Number(bytes);
  const reader = storedReader(admin, path, size);
  const multi = isMultipart(path);
  const proxy = () => {
    try {
      return mediaUrl(process.env.NEXT_PUBLIC_SITE_URL, path, mediaSecret(), Date.now(), size);
    } catch {
      return null;
    }
  };
  return {
    size,
    mime: opts.subtitled ? "video/mp4" : video.mime ?? (video.kind === "image" ? "image/jpeg" : "video/mp4"),
    async signedUrl() {
      if (!multi) return reader.signedUrl();
      const url = proxy();
      if (!url) throw new Error("Video lớn cần NEXT_PUBLIC_SITE_URL (https) để nền tảng tải file về");
      return url;
    },
    async publicUrl() {
      return proxy();
    },
    read: (start, end) => reader.read(start, end),
  };
}

/** Phụ thuộc thật cho `run-due.ts`: DB bằng service role, token qua lớp OAuth chung, file từ Storage. */
export function liveRunDeps(admin: SupabaseClient = createAdminClient(), opts: { deadline?: number; statsWorkspaceId?: string } = {}): RunDeps {
  return {
    now: () => Date.now(),
    deadline: opts.deadline,
    env: process.env,
    publishers: PUBLISHERS,
    async claim(limit) {
      const { data, error } = await admin.rpc("claim_due_posts", { p_limit: limit });
      if (error) throw new Error(`claim_due_posts: ${error.message}`);
      return (data ?? []) as PostRow[];
    },
    async video(id) {
      const base = "id, title, storage_path, size_bytes, mime, duration_sec, width, height";
      let res = await admin.from("social_videos").select(`${base}, subtitled_path, subtitled_size, kind`).eq("id", id).maybeSingle();
      // Chưa chạy migration 0040 (kind) hoặc 0038 (phụ đề): đọc lại với ít cột hơn.
      if (res.error?.code === "42703") res = await admin.from("social_videos").select(`${base}, subtitled_path, subtitled_size`).eq("id", id).maybeSingle();
      if (res.error?.code === "42703") res = await admin.from("social_videos").select(base).eq("id", id).maybeSingle();
      return (res.data as unknown as VideoRow | null) ?? null;
    },
    source: (video, opts) => storageSource(admin, video, opts),
    cover: (path) => readCover(admin, path, COVER_MAX_BYTES + 64 * 1024).catch(() => null),
    async connection(id) {
      const { data } = await admin.from("oauth_connections").select("id, account_id, status").eq("id", id).maybeSingle();
      return data ? { id: data.id as string, accountId: data.account_id as string } : null;
    },
    async token(connectionId, force) {
      if (force) await admin.from("oauth_connections").update({ access_expires_at: new Date(0).toISOString() }).eq("id", connectionId);
      return getAccessToken(admin, connectionId);
    },
    async save(postId, patch) {
      await admin.from("social_posts").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", postId);
    },
    async listProcessing(limit) {
      const { data } = await admin
        .from("social_posts")
        .select(POST_COLS)
        .eq("status", "processing")
        .or(`next_attempt_at.is.null,next_attempt_at.lte.${new Date().toISOString()}`)
        .order("next_attempt_at", { ascending: true, nullsFirst: true })
        .limit(limit);
      return (data ?? []) as PostRow[];
    },
    async listForStats(limit, since, staleBefore) {
      let q = admin
        .from("social_posts")
        .select(POST_COLS)
        .eq("status", "published")
        .not("remote_id", "is", null)
        .gte("published_at", new Date(since).toISOString())
        .or(`stats_at.is.null,stats_at.lt.${new Date(staleBefore).toISOString()}`);
      if (opts.statsWorkspaceId) q = q.eq("workspace_id", opts.statsWorkspaceId);
      const { data } = await q.order("stats_at", { ascending: true, nullsFirst: true }).limit(limit);
      return (data ?? []) as PostRow[];
    },
  };
}
