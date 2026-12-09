import { graphBase, graphVersion } from "@/lib/oauth/facebook";
import { composeCaption } from "../types";
import { count, networkFail, readJsonSafe, type Fetch, type PublishResult, type Publisher } from "./types";

/**
 * Facebook Reels Publishing API (đăng lên Fanpage): `upload_phase=start` → Facebook tự tải file từ link có chữ ký (`file_url`, máy chủ
 * Cerno không phải truyền byte) → `upload_phase=finish` với `video_state=PUBLISHED` → theo dõi `status` cho tới khi xong.
 * Giới hạn: 30 Reels qua API mỗi 24 giờ cho mỗi Page. Tài khoản kết nối là Page: `accountId` = page id, token = Page token.
 */
interface GraphError {
  error?: { message?: string; code?: number; error_subcode?: number; is_transient?: boolean };
}

export function fbFailure(status: number, json: GraphError | null, publishRef?: string | null, photo = false): PublishResult {
  const code = json?.error?.code;
  const ref = publishRef ?? null;
  if (code === 190 || code === 102 || status === 401) return { state: "failed", retryable: true, auth: true, message: "Phiên Facebook hết hạn, đang làm mới.", publishRef: ref };
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 368 || status === 429)
    return { state: "failed", retryable: true, message: photo ? "Facebook giới hạn số lần đăng, sẽ thử lại sau." : "Facebook giới hạn số lần đăng (tối đa 30 Reels/24 giờ), sẽ thử lại sau.", publishRef: ref };
  if (code === 10 || code === 200 || code === 3)
    return { state: "failed", retryable: false, message: photo ? "Facebook từ chối: Page chưa cấp quyền đăng bài. Hãy kết nối lại Page." : "Facebook từ chối: Page chưa cấp quyền đăng video. Hãy kết nối lại Page.", publishRef: ref };
  if (json?.error?.is_transient || status >= 500) return { state: "failed", retryable: true, message: "Facebook đang lỗi tạm thời, sẽ thử lại.", publishRef: ref };
  const msg = json?.error?.message ? `: ${json.error.message.slice(0, 200)}` : "";
  return { state: "failed", retryable: false, message: photo ? `Facebook từ chối ảnh${msg}` : `Facebook từ chối video${msg}`, publishRef: ref };
}

interface ReelStatus {
  status?: {
    video_status?: string;
    uploading_phase?: { status?: string };
    processing_phase?: { status?: string; error?: { message?: string } };
    publishing_phase?: { status?: string; publish_status?: string; error?: { message?: string } };
  };
  permalink_url?: string;
}

/** Trạng thái Reel → kết quả (hàm thuần). */
export function reelState(videoId: string, json: ReelStatus | null): PublishResult {
  const s = json?.status;
  const errs = [s?.processing_phase?.error?.message, s?.publishing_phase?.error?.message].filter(Boolean);
  if (s?.video_status === "error" || errs.length)
    return { state: "failed", retryable: false, message: `Facebook không xử lý được video${errs[0] ? `: ${String(errs[0]).slice(0, 200)}` : "."}`, publishRef: videoId };
  // Reel đã hẹn giờ trên Facebook, chưa tới giờ công khai.
  if (s?.publishing_phase?.publish_status === "scheduled") return { state: "processing", publishRef: videoId };
  if (s?.publishing_phase?.status === "complete" || s?.publishing_phase?.publish_status === "published") {
    const link = json?.permalink_url;
    const url = link ? (link.startsWith("http") ? link : `https://www.facebook.com${link.startsWith("/") ? "" : "/"}${link}`) : `https://www.facebook.com/reel/${videoId}`;
    return { state: "published", remoteId: videoId, url, publishRef: videoId };
  }
  return { state: "processing", publishRef: videoId };
}

export const facebookPublisher: Publisher = {
  platform: "facebook",
  async publish({ post, video, file, accessToken, accountId, env, cover, scheduleAt, f = fetch }) {
    if (!accountId) return { state: "failed", retryable: false, message: "Chưa chọn Fanpage." };
    if (video.kind === "image") return publishPhoto(post.caption, post.hashtags, graphBase(env), accountId, file, accessToken, f);
    const reels = `${graphBase(env)}/${encodeURIComponent(accountId)}/video_reels`;
    let videoId: string;
    try {
      const res = await f(reels, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ upload_phase: "start", access_token: accessToken }),
        signal: AbortSignal.timeout(30_000),
      });
      const json = await readJsonSafe<{ video_id?: string } & GraphError>(res);
      if (!res.ok || !json?.video_id) return fbFailure(res.status, json);
      videoId = json.video_id;
    } catch {
      return networkFail("Facebook");
    }
    // Từ đây đã có video_id: mọi lỗi đều mang publishRef để không tạo phiên mới khi thử lại.
    try {
      const url = await file.signedUrl();
      const res = await f(`https://rupload.facebook.com/video-upload/${graphVersion(env)}/${encodeURIComponent(videoId)}`, {
        method: "POST",
        headers: { authorization: `OAuth ${accessToken}`, file_url: url },
        signal: AbortSignal.timeout(120_000),
      });
      const json = await readJsonSafe<{ success?: boolean } & GraphError>(res);
      if (!res.ok || json?.success === false) return fbFailure(res.status, json, videoId);
    } catch {
      return { ...(networkFail("Facebook") as Extract<PublishResult, { state: "failed" }>), publishRef: videoId };
    }
    // Ảnh bìa đặt TRƯỚC khi xuất bản (sau đó Facebook có thể khoá ảnh của Reel). Lỗi không làm hỏng bài.
    let coverNote: string | null = null;
    if (cover) {
      const bytes = await cover().catch(() => null);
      coverNote = bytes ? await setFacebookThumbnail(graphBase(env), videoId, bytes, accessToken, f) : "Không đọc được ảnh bìa đã chọn, Facebook dùng ảnh tự động.";
    }
    const r = await finish(post.caption, post.hashtags, reels, videoId, accessToken, f, scheduleAt);
    if (scheduleAt && r.state === "processing")
      return { state: "scheduled", remoteId: videoId, url: `https://www.facebook.com/reel/${videoId}`, publishRef: videoId, notice: coverNote };
    return coverNote && r.state === "processing" ? { ...r, notice: coverNote } : r;
  },
  async checkStatus({ post, accessToken, accountId, env, f = fetch }) {
    const videoId = post.publish_ref;
    if (!videoId) return { state: "failed", retryable: false, message: "Thiếu mã video Facebook." };
    try {
      const res = await f(`${graphBase(env)}/${encodeURIComponent(videoId)}?fields=status,permalink_url&access_token=${encodeURIComponent(accessToken)}`, { signal: AbortSignal.timeout(15_000) });
      const json = await readJsonSafe<ReelStatus & GraphError>(res);
      if (!res.ok) return fbFailure(res.status, json, videoId);
      const r = reelState(videoId, json);
      // Đã tải xong mà chưa từng xuất bản (lần trước lỗi ở bước finish): xuất bản lại một lần.
      const ph = json?.status?.publishing_phase?.status;
      if (
        r.state === "processing" &&
        json?.status?.uploading_phase?.status === "complete" &&
        (!ph || ph === "not_started") &&
        json?.status?.publishing_phase?.publish_status !== "scheduled" &&
        accountId
      ) {
        return finish(post.caption, post.hashtags, `${graphBase(env)}/${encodeURIComponent(accountId)}/video_reels`, videoId, accessToken, f);
      }
      return r;
    } catch {
      return { state: "processing", publishRef: videoId };
    }
  },
  async reschedule({ ref, at, accessToken, env, f = fetch }) {
    try {
      const res = await f(`${graphBase(env)}/${encodeURIComponent(ref)}`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ scheduled_publish_time: String(Math.floor(at / 1000)), access_token: accessToken }),
        signal: AbortSignal.timeout(30_000),
      });
      const json = await readJsonSafe<{ success?: boolean } & GraphError>(res);
      if (res.ok && json?.success !== false && !json?.error) return null;
    } catch {
      /* ghi chú bên dưới */
    }
    return "Không đổi được giờ hẹn trên Facebook. Bạn có thể đổi trong Meta Business Suite.";
  },
  async remove({ ref, accessToken, env, f = fetch }) {
    try {
      const res = await f(`${graphBase(env)}/${encodeURIComponent(ref)}?access_token=${encodeURIComponent(accessToken)}`, { method: "DELETE", signal: AbortSignal.timeout(30_000) });
      const json = await readJsonSafe<{ success?: boolean } & GraphError>(res);
      // Đã bị xoá trước đó (100/404) cũng coi là xong.
      if ((res.ok && json?.success !== false) || res.status === 404 || json?.error?.code === 100) return null;
    } catch {
      /* ghi chú bên dưới */
    }
    return "Không xoá được Reel đã hẹn trên Facebook. Hãy xoá trong Meta Business Suite để bài không tự đăng.";
  },
  async fetchStats({ posts, accessToken, env, f = fetch }) {
    const out = new Map<string, { views?: number; likes?: number; comments?: number; shares?: number }>();
    for (const p of posts) {
      if (!p.remote_id) continue;
      // Bài ảnh: mã bài dạng "<page>_<post>", đọc lượt bày tỏ cảm xúc/bình luận/chia sẻ của bài (không có lượt xem).
      if (p.remote_id.includes("_")) {
        try {
          const res = await f(
            `${graphBase(env)}/${encodeURIComponent(p.remote_id)}?fields=reactions.summary(total_count).limit(0),comments.summary(true).limit(0),shares&access_token=${encodeURIComponent(accessToken)}`,
            { signal: AbortSignal.timeout(15_000) },
          );
          if (!res.ok) continue;
          const j = await readJsonSafe<{ reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } }; shares?: { count?: number } }>(res);
          out.set(p.remote_id, { likes: count(j?.reactions?.summary?.total_count), comments: count(j?.comments?.summary?.total_count), shares: count(j?.shares?.count) });
        } catch {
          /* lượt sau thử lại */
        }
        continue;
      }
      try {
        // CHƯA kiểm với Page thật: tên metric của Reels có thể đổi theo phiên bản Graph API.
        const res = await f(
          `${graphBase(env)}/${encodeURIComponent(p.remote_id)}?fields=likes.summary(true).limit(0),comments.summary(true).limit(0),video_insights.metric(blue_reels_play_count)&access_token=${encodeURIComponent(accessToken)}`,
          { signal: AbortSignal.timeout(15_000) },
        );
        if (!res.ok) continue;
        const j = await readJsonSafe<{
          likes?: { summary?: { total_count?: number } };
          comments?: { summary?: { total_count?: number } };
          video_insights?: { data?: { name?: string; values?: { value?: number }[] }[] };
        }>(res);
        const plays = j?.video_insights?.data?.find((d) => d.name === "blue_reels_play_count")?.values?.[0]?.value;
        out.set(p.remote_id, { views: count(plays), likes: count(j?.likes?.summary?.total_count), comments: count(j?.comments?.summary?.total_count) });
      } catch {
        /* lượt sau thử lại */
      }
    }
    return out;
  },
};

/**
 * Bài ẢNH lên Page: `POST /{page-id}/photos` với `url` = link có chữ ký (Facebook tự tải ảnh) và chữ bài ở `message`. Đăng ngay, không
 * qua bước xử lý. CHƯA kiểm với Page thật.
 */
export async function publishPhoto(caption: string, hashtags: string[], base: string, pageId: string, file: { signedUrl(): Promise<string> }, accessToken: string, f: Fetch): Promise<PublishResult> {
  try {
    const res = await f(`${base}/${encodeURIComponent(pageId)}/photos`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ url: await file.signedUrl(), message: composeCaption(caption, hashtags).slice(0, 2200), published: "true", access_token: accessToken }),
      signal: AbortSignal.timeout(60_000),
    });
    const json = await readJsonSafe<{ id?: string; post_id?: string } & GraphError>(res);
    if (!res.ok || !(json?.post_id || json?.id)) return fbFailure(res.status, json, null, true);
    const id = json.post_id ?? json.id!;
    return { state: "published", remoteId: id, url: `https://www.facebook.com/${encodeURIComponent(id)}` };
  } catch {
    return networkFail("Facebook");
  }
}

/** Ảnh bìa của video (`/{video-id}/thumbnails`, `is_preferred`). CHƯA kiểm với Reel thật. Lỗi trả câu ghi chú. */
export async function setFacebookThumbnail(base: string, videoId: string, bytes: Uint8Array, accessToken: string, f: Fetch): Promise<string | null> {
  try {
    const form = new FormData();
    form.set("source", new Blob([bytes as unknown as BlobPart], { type: "image/jpeg" }), "cover.jpg");
    form.set("is_preferred", "true");
    form.set("access_token", accessToken);
    const res = await f(`${base}/${encodeURIComponent(videoId)}/thumbnails`, { method: "POST", body: form, signal: AbortSignal.timeout(60_000) });
    const json = await readJsonSafe<{ success?: boolean } & GraphError>(res);
    if (res.ok && json?.success !== false && !json?.error) return null;
  } catch {
    /* ghi chú bên dưới */
  }
  return "Chưa đặt được ảnh bìa trên Facebook. Bạn có thể đổi ảnh bìa của Reel trong Meta Business Suite.";
}

async function finish(caption: string, hashtags: string[], reels: string, videoId: string, accessToken: string, f: typeof fetch, scheduleAt?: number | null): Promise<PublishResult> {
  try {
    const params = new URLSearchParams({
      upload_phase: "finish",
      video_id: videoId,
      video_state: scheduleAt ? "SCHEDULED" : "PUBLISHED",
      description: composeCaption(caption, hashtags).slice(0, 2200),
      access_token: accessToken,
    });
    // Hẹn giờ của Facebook: Reel tự công khai vào mốc này (giây Unix). CHƯA kiểm với Page thật.
    if (scheduleAt) params.set("scheduled_publish_time", String(Math.floor(scheduleAt / 1000)));
    const res = await f(reels, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(30_000),
    });
    const json = await readJsonSafe<{ success?: boolean } & GraphError>(res);
    if (!res.ok || json?.success === false) return fbFailure(res.status, json, videoId);
    return { state: "processing", publishRef: videoId };
  } catch {
    return { ...(networkFail("Facebook") as Extract<PublishResult, { state: "failed" }>), publishRef: videoId };
  }
}
