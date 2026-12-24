import { graphBase, graphVersion } from "@/lib/oauth/facebook";
import { composeCaption, isStory, postFormat } from "../types";
import { count, networkFail, rawErr, readJsonSafe, type Fetch, type PublishResult, type Publisher } from "./types";

/**
 * Facebook Reels Publishing API (đăng lên Fanpage): `upload_phase=start` → Facebook tự tải file từ link có chữ ký (`file_url`, máy chủ
 * Cerno không phải truyền byte) → `upload_phase=finish` với `video_state=PUBLISHED` → theo dõi `status` cho tới khi xong.
 * Giới hạn: 30 Reels qua API mỗi 24 giờ cho mỗi Page. Tài khoản kết nối là Page: `accountId` = page id, token = Page token.
 *
 * VIDEO DÀI (khung ngang, hoặc dài hơn `FB_REEL_MAX_SEC` mà Reels API không nhận; `postFormat`): đăng thành video thường của Page qua
 * `POST /{page-id}/videos` với `file_url` (Facebook tự tải file), `publish_ref = v:<video id>` để phân biệt với Reel (mã trần).
 * CHƯA kiểm với Page thật.
 */
interface GraphError {
  error?: { message?: string; code?: number; error_subcode?: number; is_transient?: boolean };
}

export function fbFailure(status: number, json: GraphError | null, publishRef?: string | null, photo = false): PublishResult {
  const code = json?.error?.code;
  const ref = publishRef ?? null;
  const raw = rawErr("facebook", status, code && `code ${code}`, json?.error?.error_subcode && `subcode ${json.error.error_subcode}`, json?.error?.message);
  if (code === 190 || code === 102 || status === 401) return { state: "failed", retryable: true, auth: true, message: "Phiên Facebook hết hạn, đang làm mới.", publishRef: ref };
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 368 || status === 429)
    return { state: "failed", retryable: true, message: photo ? "Facebook giới hạn số lần đăng, sẽ thử lại sau." : "Facebook giới hạn số lần đăng (tối đa 30 Reels/24 giờ), sẽ thử lại sau.", publishRef: ref };
  if (code === 10 || code === 200 || code === 3)
    return { state: "failed", retryable: false, message: photo ? "Facebook từ chối: Page chưa cấp quyền đăng bài. Hãy kết nối lại Page." : "Facebook từ chối: Page chưa cấp quyền đăng video. Hãy kết nối lại Page." + raw, publishRef: ref };
  if (json?.error?.is_transient || status >= 500) return { state: "failed", retryable: true, message: "Facebook đang lỗi tạm thời, sẽ thử lại.", publishRef: ref };
  const msg = json?.error?.message ? `: ${json.error.message.slice(0, 200)}` : "";
  return { state: "failed", retryable: false, message: photo ? `Facebook từ chối ảnh${msg}${raw}` : `Facebook từ chối video${msg}${raw}`, publishRef: ref };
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

/** `publish_ref` → mã video + có phải video dài (video thường của Page) không. Reel lưu mã trần (bài cũ giữ nguyên). */
export function fbRef(ref: string | null | undefined): { id: string; long: boolean } | null {
  if (!ref) return null;
  return ref.startsWith("v:") ? { id: ref.slice(2), long: true } : { id: ref, long: false };
}

export const fbVideoUrl = (id: string) => `https://www.facebook.com/watch/?v=${encodeURIComponent(id)}`;

/** Trạng thái video DÀI của Page → kết quả (hàm thuần). */
export function longVideoState(videoId: string, json: ReelStatus | null): PublishResult {
  const ref = `v:${videoId}`;
  const s = json?.status;
  const errs = [s?.processing_phase?.error?.message, s?.publishing_phase?.error?.message].filter(Boolean);
  if (s?.video_status === "error" || errs.length)
    return { state: "failed", retryable: false, message: `Facebook không xử lý được video${errs[0] ? `: ${String(errs[0]).slice(0, 200)}` : "."}`, publishRef: ref };
  if (s?.publishing_phase?.publish_status === "scheduled") return { state: "processing", publishRef: ref };
  if (s?.publishing_phase?.status === "complete" || s?.publishing_phase?.publish_status === "published" || s?.video_status === "ready") {
    const link = json?.permalink_url;
    const url = link ? (link.startsWith("http") ? link : `https://www.facebook.com${link.startsWith("/") ? "" : "/"}${link}`) : fbVideoUrl(videoId);
    return { state: "published", remoteId: videoId, url, publishRef: ref };
  }
  return { state: "processing", publishRef: ref };
}

/** Video dài lên Page: một lần gọi `/{page}/videos` với `file_url`; Facebook tự tải và xử lý. */
async function publishLong(args: { caption: string; hashtags: string[]; title: string; base: string; pageId: string; url: string; accessToken: string; scheduleAt?: number | null; f: Fetch }): Promise<PublishResult> {
  const { base, pageId, accessToken, scheduleAt, f } = args;
  const params = new URLSearchParams({
    file_url: args.url,
    description: composeCaption(args.caption, args.hashtags).slice(0, 5000),
    access_token: accessToken,
  });
  if (args.title.trim()) params.set("title", args.title.trim().slice(0, 255));
  // Hẹn giờ: video chưa công khai, Facebook tự đăng vào mốc này (giây Unix).
  if (scheduleAt) {
    params.set("published", "false");
    params.set("scheduled_publish_time", String(Math.floor(scheduleAt / 1000)));
  } else params.set("published", "true");
  try {
    const res = await f(`${base}/${encodeURIComponent(pageId)}/videos`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(120_000),
    });
    const json = await readJsonSafe<{ id?: string } & GraphError>(res);
    if (!res.ok || !json?.id) return fbFailure(res.status, json);
    return { state: "processing", publishRef: `v:${json.id}` };
  } catch {
    return networkFail("Facebook");
  }
}

interface FbStat {
  likes?: { summary?: { total_count?: number } };
  comments?: { summary?: { total_count?: number } };
  data?: { name?: string; values?: { value?: number }[] }[];
}

/** Một số liệu của video. null = Facebook không cho đọc (thiếu quyền, sai trường); lỗi tạm thời thì ném để giữ số cũ. */
async function fbStat(url: string, accessToken: string, f: Fetch): Promise<FbStat | null> {
  const res = await f(`${url}&access_token=${encodeURIComponent(accessToken)}`, { signal: AbortSignal.timeout(15_000) });
  const json = await readJsonSafe<FbStat & GraphError>(res);
  if (res.ok && json) return json;
  const code = json?.error?.code ?? 0;
  console.warn("[publish/stats] facebook", res.status, code, String(json?.error?.message ?? "").slice(0, 160));
  if (code === 10 || code === 100 || (code >= 200 && code < 300)) return null;
  throw new Error("facebook_stats");
}

export const facebookPublisher: Publisher = {
  platform: "facebook",
  async publish({ post, video, file, extra = [], accessToken, accountId, env, cover, scheduleAt, f = fetch }) {
    if (!accountId) return { state: "failed", retryable: false, message: "Chưa chọn Fanpage." };
    const story = isStory(post.options);
    if (video.kind === "image") {
      if (story) return publishPhotoStory(graphBase(env), accountId, file, accessToken, f);
      if (extra.length) return publishCarousel(post.caption, post.hashtags, graphBase(env), accountId, [file, ...extra], accessToken, f);
      return publishPhoto(post.caption, post.hashtags, graphBase(env), accountId, file, accessToken, f);
    }
    if (!story && postFormat("facebook", { durationSec: video.duration_sec, width: video.width ?? null, height: video.height ?? null }) === "long") {
      let url: string;
      try {
        url = await file.signedUrl();
      } catch {
        return { state: "failed", retryable: true, message: "Không tạo được link tải video cho Facebook, sẽ thử lại." };
      }
      const r = await publishLong({ caption: post.caption, hashtags: post.hashtags, title: post.title || "", base: graphBase(env), pageId: accountId, url, accessToken, scheduleAt, f });
      if (r.state !== "processing") return r;
      const id = r.publishRef.slice(2);
      let coverNote: string | null = null;
      if (cover) {
        const bytes = await cover().catch(() => null);
        coverNote = bytes ? await setFacebookThumbnail(graphBase(env), id, bytes, accessToken, f) : "Không đọc được ảnh bìa đã chọn, Facebook dùng ảnh tự động.";
      }
      if (scheduleAt) return { state: "scheduled", remoteId: id, url: fbVideoUrl(id), publishRef: r.publishRef, notice: coverNote };
      return coverNote ? { ...r, notice: coverNote } : r;
    }
    const reels = `${graphBase(env)}/${encodeURIComponent(accountId)}/${story ? "video_stories" : "video_reels"}`;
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
    if (cover && !story) {
      const bytes = await cover().catch(() => null);
      coverNote = bytes ? await setFacebookThumbnail(graphBase(env), videoId, bytes, accessToken, f) : "Không đọc được ảnh bìa đã chọn, Facebook dùng ảnh tự động.";
    }
    const r = await finish(post.caption, post.hashtags, reels, videoId, accessToken, f, scheduleAt, story);
    if (scheduleAt && r.state === "processing")
      return { state: "scheduled", remoteId: videoId, url: `https://www.facebook.com/reel/${videoId}`, publishRef: videoId, notice: coverNote };
    return coverNote && r.state === "processing" ? { ...r, notice: coverNote } : r;
  },
  async checkStatus({ post, accessToken, accountId, env, f = fetch }) {
    const ref = fbRef(post.publish_ref);
    if (!ref) return { state: "failed", retryable: false, message: "Thiếu mã video Facebook." };
    const videoId = ref.id;
    if (ref.long) {
      try {
        const res = await f(`${graphBase(env)}/${encodeURIComponent(videoId)}?fields=status,permalink_url&access_token=${encodeURIComponent(accessToken)}`, { signal: AbortSignal.timeout(15_000) });
        const json = await readJsonSafe<ReelStatus & GraphError>(res);
        if (!res.ok) return fbFailure(res.status, json, post.publish_ref);
        return longVideoState(videoId, json);
      } catch {
        return { state: "processing", publishRef: post.publish_ref! };
      }
    }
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
        !isStory(post.options) &&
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
      const res = await f(`${graphBase(env)}/${encodeURIComponent(fbRef(ref)?.id ?? ref)}`, {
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
      const res = await f(`${graphBase(env)}/${encodeURIComponent(fbRef(ref)?.id ?? ref)}?access_token=${encodeURIComponent(accessToken)}`, { method: "DELETE", signal: AbortSignal.timeout(30_000) });
      const json = await readJsonSafe<{ success?: boolean } & GraphError>(res);
      // Đã bị xoá trước đó (100/404) cũng coi là xong.
      if ((res.ok && json?.success !== false) || res.status === 404 || json?.error?.code === 100) return null;
    } catch {
      /* ghi chú bên dưới */
    }
    return "Không xoá được video đã hẹn trên Facebook. Hãy xoá trong Meta Business Suite để bài không tự đăng.";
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
      const video = `${graphBase(env)}/${encodeURIComponent(p.remote_id)}`;
      try {
        // Hỏi riêng từng số: Graph từ chối CẢ yêu cầu khi thiếu quyền của một trường (lượt xem cần `read_insights`).
        const viewsOf = async (metric: string) =>
          count((await fbStat(`${video}/video_insights?metric=${metric}`, accessToken, f))?.data?.find((d) => d.name === metric)?.values?.[0]?.value);
        const [likes, comments, reelViews] = await Promise.all([
          fbStat(`${video}?fields=likes.summary(true).limit(0)`, accessToken, f),
          fbStat(`${video}?fields=comments.summary(true).limit(0)`, accessToken, f),
          viewsOf("blue_reels_play_count"),
        ]);
        // Facebook biến cả video dài thành Reel, nên chỉ hỏi chỉ số video thường khi không có chỉ số Reel.
        const views = reelViews ?? (fbRef(p.publish_ref)?.long ? await viewsOf("total_video_views") : undefined);
        if (likes || comments || views !== undefined)
          out.set(p.remote_id, {
            views,
            likes: count(likes?.likes?.summary?.total_count),
            comments: count(comments?.comments?.summary?.total_count),
          });
      } catch {
        /* lượt sau thử lại, giữ số cũ */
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

async function finish(caption: string, hashtags: string[], reels: string, videoId: string, accessToken: string, f: typeof fetch, scheduleAt?: number | null, story = false): Promise<PublishResult> {
  try {
    // Story không có chữ bài và không hẹn giờ: chỉ cần chốt phiên tải lên.
    const params = story ? new URLSearchParams({ upload_phase: "finish", video_id: videoId, access_token: accessToken }) : new URLSearchParams({
      upload_phase: "finish",
      video_id: videoId,
      video_state: scheduleAt ? "SCHEDULED" : "PUBLISHED",
      description: composeCaption(caption, hashtags).slice(0, 2200),
      access_token: accessToken,
    });
    // Hẹn giờ của Facebook: Reel tự công khai vào mốc này (giây Unix). CHƯA kiểm với Page thật.
    if (scheduleAt && !story) params.set("scheduled_publish_time", String(Math.floor(scheduleAt / 1000)));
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

/** Tải MỘT ảnh lên Page ở dạng CHƯA đăng (`published=false`), trả mã ảnh. Facebook tự tải ảnh từ link có chữ ký. */
async function uploadUnpublishedPhoto(base: string, pageId: string, file: { signedUrl(): Promise<string> }, accessToken: string, f: Fetch): Promise<{ id: string } | PublishResult> {
  const res = await f(`${base}/${encodeURIComponent(pageId)}/photos`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ url: await file.signedUrl(), published: "false", access_token: accessToken }),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await readJsonSafe<{ id?: string } & GraphError>(res);
  if (!res.ok || !json?.id) return fbFailure(res.status, json, null, true);
  return { id: json.id };
}

/**
 * Bài NHIỀU ẢNH (carousel) lên Page: tải từng ảnh ở dạng chưa đăng rồi `POST /{page}/feed` với `attached_media`. Ảnh chưa đăng nếu bước
 * cuối lỗi thì không hiện ở đâu, nên thử lại không gây đăng trùng. CHƯA kiểm với Page thật.
 */
export async function publishCarousel(caption: string, hashtags: string[], base: string, pageId: string, files: { signedUrl(): Promise<string> }[], accessToken: string, f: Fetch): Promise<PublishResult> {
  try {
    const ids: string[] = [];
    for (const file of files) {
      const r = await uploadUnpublishedPhoto(base, pageId, file, accessToken, f);
      if ("state" in r) return r;
      ids.push(r.id);
    }
    const params = new URLSearchParams({ message: composeCaption(caption, hashtags).slice(0, 2200), access_token: accessToken });
    ids.forEach((id, i) => params.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
    const res = await f(`${base}/${encodeURIComponent(pageId)}/feed`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(60_000),
    });
    const json = await readJsonSafe<{ id?: string } & GraphError>(res);
    if (!res.ok || !json?.id) return fbFailure(res.status, json, null, true);
    return { state: "published", remoteId: json.id, url: `https://www.facebook.com/${encodeURIComponent(json.id)}` };
  } catch {
    return networkFail("Facebook");
  }
}

/** Story ẢNH của Page: ảnh chưa đăng → `POST /{page}/photo_stories` với `photo_id`. CHƯA kiểm với Page thật. */
export async function publishPhotoStory(base: string, pageId: string, file: { signedUrl(): Promise<string> }, accessToken: string, f: Fetch): Promise<PublishResult> {
  try {
    const up = await uploadUnpublishedPhoto(base, pageId, file, accessToken, f);
    if ("state" in up) return up;
    const res = await f(`${base}/${encodeURIComponent(pageId)}/photo_stories`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ photo_id: up.id, access_token: accessToken }),
      signal: AbortSignal.timeout(60_000),
    });
    const json = await readJsonSafe<{ success?: boolean; post_id?: string } & GraphError>(res);
    if (!res.ok || json?.success === false || json?.error) return fbFailure(res.status, json, null, true);
    const id = json?.post_id ?? up.id;
    return { state: "published", remoteId: id, url: `https://www.facebook.com/${encodeURIComponent(pageId)}/` };
  } catch {
    return networkFail("Facebook");
  }
}
