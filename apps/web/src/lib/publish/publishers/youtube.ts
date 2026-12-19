import { YoutubeOptions, composeCaption, postFormat } from "../types";
import { NextVideo, nextCommentText, withNextLink } from "../yt-extras";
import { count, joinNotice, networkFail, readJsonSafe, type Fetch, type PostRow, type PublishResult, type Publisher } from "./types";

/**
 * YouTube Data API v3, tải lên kiểu resumable (`videos.insert`, 1.600 đơn vị hạn mức/lần): mở phiên kèm thông tin video → PUT từng đoạn
 * 8 MB (`Content-Range`) → nhận id video. Shorts = video dọc ngắn; YouTube tự xếp vào Shorts, không cần cờ riêng. Video dài dùng cùng API.
 * Project Google chưa xác minh: video bị ép riêng tư dù chọn công khai (ghi chú `notice`, không coi là lỗi).
 */
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";
export const YT_CHUNK = 8 * 1024 * 1024; // bội số của 256 KB (yêu cầu của YouTube)

interface YtError {
  error?: { code?: number; message?: string; errors?: { reason?: string }[] };
}

/** Hạn mức YouTube đặt lại lúc nửa đêm giờ Thái Bình Dương (~07:00–08:00 UTC): thử lại sau 08:10 UTC kế tiếp. */
export function nextQuotaReset(now: number): number {
  const d = new Date(now);
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 8, 10);
  return t > now ? t : t + 86400_000;
}

/** Phân loại lỗi của YouTube. */
export function ytFailure(status: number, json: YtError | null, now = Date.now()): PublishResult {
  const reasons = (json?.error?.errors ?? []).map((e) => e.reason ?? "");
  if (status === 401) return { state: "failed", retryable: true, auth: true, message: "Phiên YouTube hết hạn, đang làm mới." };
  if (reasons.some((r) => /quotaExceeded|uploadLimitExceeded|dailyLimitExceeded|rateLimitExceeded/.test(r)))
    return { state: "failed", retryable: true, retryAt: nextQuotaReset(now), message: "YouTube báo hết hạn mức tải lên hôm nay, sẽ thử lại khi hạn mức đặt lại." };
  if (reasons.some((r) => /youtubeSignupRequired|forbidden|insufficientPermissions/.test(r)) || status === 403)
    return { state: "failed", retryable: false, message: "YouTube từ chối: tài khoản chưa có kênh hoặc thiếu quyền tải video. Hãy kết nối lại." };
  if (status >= 500 || status === 429) return { state: "failed", retryable: true, message: "YouTube đang lỗi tạm thời, sẽ thử lại." };
  const msg = json?.error?.message ? `: ${json.error.message.slice(0, 200)}` : "";
  return { state: "failed", retryable: false, message: `YouTube từ chối video${msg}` };
}

/** Tags hợp lệ với YouTube: bỏ `<` `>` `,` `#`, mỗi tag ≤ 100 ký tự, tổng ≤ 500 (tag có khoảng trắng tính thêm 2 dấu nháy, mỗi tag 1 dấu phẩy); vượt thì bỏ tag thừa. */
export function cleanTags(raw: string[]): string[] {
  const out: string[] = [];
  let total = 0;
  for (const r of raw) {
    const t = r.replace(/[<>,#]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    const cost = t.length + (t.includes(" ") ? 2 : 0) + 1;
    if (!t || out.includes(t) || total + cost > 480) continue; // 480 < 500: chừa lề cho cách đếm của YouTube
    out.push(t);
    total += cost;
  }
  return out;
}

export function ytMetadata(post: PostRow, scheduleAt?: number | null) {
  const o = YoutubeOptions.parse(post.options ?? {});
  const tags = cleanTags([...o.tags, ...post.hashtags]);
  return {
    snippet: {
      title: post.title.slice(0, 100),
      description: withNextLink(composeCaption(post.caption, post.hashtags), o.next),
      tags,
      categoryId: o.categoryId,
    },
    // Hẹn giờ của YouTube: video để riêng tư kèm `publishAt`, tới giờ YouTube tự chuyển sang công khai.
    status: scheduleAt
      ? { privacyStatus: "private", publishAt: new Date(scheduleAt).toISOString(), selfDeclaredMadeForKids: o.madeForKids }
      : { privacyStatus: o.privacy, selfDeclaredMadeForKids: o.madeForKids },
  };
}

/** Link xem video: video ngắn (Shorts) mở ở /shorts, video dài ở /watch. */
export const youtubeUrl = (id: string, format: "short" | "long" = "short") =>
  format === "long" ? `https://www.youtube.com/watch?v=${id}` : `https://www.youtube.com/shorts/${id}`;
const shortsUrl = (id: string) => youtubeUrl(id);

/** Lỗi khi sửa/xoá video đã hẹn → câu ghi chú (null = được). Thiếu quyền `youtube.force-ssl` (kết nối cũ) thì YouTube trả 403. */
function remoteError(status: number, kind: "reschedule" | "remove"): string | null {
  if (status >= 200 && status < 300) return null;
  const denied = status === 401 || status === 403;
  if (kind === "reschedule")
    return denied
      ? "YouTube chưa cho đổi giờ hẹn vì thiếu quyền quản lý video. Hãy kết nối lại tài khoản YouTube (tab Tài khoản), hoặc đổi giờ trong YouTube Studio."
      : "Không đổi được giờ hẹn trên YouTube. Bạn có thể đổi trong YouTube Studio.";
  return denied
    ? "YouTube chưa cho xoá video đã hẹn vì thiếu quyền quản lý video. Hãy xoá video đó trong YouTube Studio để nó không tự công khai."
    : "Không xoá được video đã hẹn trên YouTube. Hãy xoá trong YouTube Studio để nó không tự công khai.";
}

/** Trạng thái video đã hẹn (hàm thuần): đã công khai → published; còn riêng tư chờ giờ → processing. */
export function ytScheduledState(videoId: string, item: { status?: { privacyStatus?: string; publishAt?: string } } | null, now = Date.now(), url = shortsUrl(videoId)): PublishResult {
  if (!item) return { state: "failed", retryable: false, message: "Video đã hẹn giờ không còn trên YouTube (có thể đã bị xoá trong YouTube Studio)." };
  const privacy = item.status?.privacyStatus;
  if (privacy === "public" || privacy === "unlisted") return { state: "published", remoteId: videoId, url, publishRef: videoId, notice: null };
  const at = item.status?.publishAt ? Date.parse(item.status.publishAt) : NaN;
  if (Number.isFinite(at) && at > now - 3 * 3600_000) return { state: "processing", publishRef: videoId };
  return {
    state: "published",
    remoteId: videoId,
    url,
    publishRef: videoId,
    notice: "Video vẫn đang ở chế độ riêng tư trên YouTube (giờ hẹn đã bị bỏ). Bạn có thể công khai trong YouTube Studio.",
  };
}

/**
 * Đặt ảnh bìa (`thumbnails.set`, 50 đơn vị hạn mức). Không làm hỏng bài: lỗi chỉ trả câu ghi chú.
 * YouTube chỉ cho ảnh bìa tuỳ chỉnh khi kênh đã xác minh số điện thoại (lỗi 403).
 */
export async function setYoutubeThumbnail(videoId: string, bytes: Uint8Array, accessToken: string, f: Fetch): Promise<string | null> {
  try {
    const res = await f(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "image/jpeg", "content-length": String(bytes.byteLength) },
      body: bytes as unknown as BodyInit,
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) return null;
    if (res.status === 403)
      return "Chưa đặt được ảnh bìa trên YouTube: kênh cần xác minh số điện thoại (youtube.com/verify) để dùng ảnh bìa tuỳ chỉnh. Bạn có thể đặt lại trong YouTube Studio.";
    return "Chưa đặt được ảnh bìa trên YouTube. Bạn có thể đặt lại trong YouTube Studio.";
  } catch {
    return "Chưa đặt được ảnh bìa trên YouTube. Bạn có thể đặt lại trong YouTube Studio.";
  }
}

/** Thời gian chờ YouTube xử lý video trước khi đặt ảnh bìa (đổi được trong test). */
export const YT_PROCESS_WAIT = { tries: 12, delayMs: 7_000 };

/**
 * Chờ YouTube xử lý xong video vừa tải lên (`processingDetails.processingStatus`). Đặt ảnh bìa khi video còn đang xử lý thì
 * YouTube trả thành công nhưng sau đó thay bằng ảnh tự động (đã gặp với video hẹn giờ). Không đọc được trạng thái = coi như xong.
 */
export async function waitYoutubeProcessed(videoId: string, accessToken: string, f: Fetch, wait = YT_PROCESS_WAIT): Promise<void> {
  for (let i = 0; i < wait.tries; i++) {
    try {
      const res = await f(`https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=${encodeURIComponent(videoId)}`, {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return;
      const json = await readJsonSafe<{ items?: { processingDetails?: { processingStatus?: string } }[] }>(res);
      const st = json?.items?.[0]?.processingDetails?.processingStatus;
      if (st !== "processing") return;
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, wait.delayMs));
  }
}

/** Playlist của kênh (`playlists.list?mine=true`, 1 đơn vị hạn mức/lần, tối đa 4 trang x 50). Cần quyền đọc: lỗi thì trả `error`. */
export async function listYoutubePlaylists(accessToken: string, f: Fetch = fetch): Promise<{ playlists: { id: string; title: string }[] } | { error: string; needsReconnect?: boolean }> {
  const out: { id: string; title: string }[] = [];
  let page = "";
  for (let i = 0; i < 4; i++) {
    let res: Response;
    try {
      res = await f(`https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`, {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      return { error: "Không kết nối được YouTube để lấy danh sách playlist." };
    }
    const json = await readJsonSafe<{ items?: { id?: string; snippet?: { title?: string } }[]; nextPageToken?: string } & YtError>(res);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) return { error: "YouTube chưa cho đọc playlist. Hãy kết nối lại tài khoản YouTube.", needsReconnect: true };
      return { error: "Không lấy được danh sách playlist từ YouTube." };
    }
    for (const it of json?.items ?? []) if (it.id) out.push({ id: it.id, title: (it.snippet?.title ?? it.id).slice(0, 150) });
    if (!json?.nextPageToken) break;
    page = json.nextPageToken;
  }
  return { playlists: out };
}

/** Danh mục video đặt được ở vùng Việt Nam, tên tiếng Việt (`videoCategories.list`, chỉ lấy `assignable`). */
export async function listYoutubeCategories(accessToken: string, f: Fetch = fetch): Promise<{ id: string; title: string }[] | null> {
  try {
    const res = await f("https://www.googleapis.com/youtube/v3/videoCategories?part=snippet&regionCode=VN&hl=vi", {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const json = await readJsonSafe<{ items?: { id?: string; snippet?: { title?: string; assignable?: boolean } }[] }>(res);
    const list = (json?.items ?? []).filter((i) => i.id && /^\d{1,3}$/.test(i.id) && i.snippet?.assignable && i.snippet.title).map((i) => ({ id: i.id!, title: i.snippet!.title! }));
    return list.length ? list : null;
  } catch {
    return null;
  }
}

/** Thêm video vào playlist (`playlistItems.insert`, 50 đơn vị, cần quyền `youtube.force-ssl`). Không làm hỏng bài: lỗi chỉ trả câu ghi chú. */
export async function addToYoutubePlaylist(videoId: string, playlistId: string, accessToken: string, f: Fetch): Promise<string | null> {
  const note = "Video đã đăng nhưng chưa thêm được vào playlist. Bạn có thể thêm trong YouTube Studio.";
  try {
    const res = await f("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: "youtube#video", videoId } } }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return null;
    if (res.status === 401 || res.status === 403) return "Video đã đăng nhưng chưa thêm được vào playlist vì thiếu quyền. Hãy kết nối lại tài khoản YouTube (tab Tài khoản) rồi thêm thủ công trong YouTube Studio.";
    if (res.status === 404) return "Video đã đăng nhưng playlist đã chọn không còn tồn tại.";
    return note;
  } catch {
    return note;
  }
}

/**
 * Đăng bình luận có link video dài lên chính Short (`commentThreads.insert`, 50 đơn vị, cần quyền `youtube.force-ssl`).
 * API không ghim được bình luận nên người dùng tự ghim ở Studio. Không làm hỏng bài: lỗi chỉ trả câu ghi chú.
 */
export async function postNextComment(videoId: string, next: NextVideo, accessToken: string, f: Fetch): Promise<string | null> {
  const note = "Video đã đăng nhưng chưa đăng được bình luận có link. Bạn có thể tự đăng trong YouTube Studio.";
  try {
    const res = await f("https://www.googleapis.com/youtube/v3/commentThreads?part=snippet", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: nextCommentText(next) } } } }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return null;
    if (res.status === 401 || res.status === 403)
      return "Video đã đăng nhưng chưa đăng được bình luận có link: thiếu quyền hoặc kênh đang tắt bình luận. Hãy kết nối lại tài khoản YouTube (tab Tài khoản) hoặc tự đăng trong YouTube Studio.";
    return note;
  } catch {
    return note;
  }
}

export const youtubePublisher: Publisher = {
  platform: "youtube",
  async publish({ post, video, file, accessToken, cover, scheduleAt, f = fetch }) {
    // Video dọc ≤ 3 phút YouTube tự xếp vào Shorts; video dài/khung ngang là video thường (cùng một API, chỉ khác link xem).
    const format = postFormat("youtube", { durationSec: video.duration_sec, width: video.width ?? null, height: video.height ?? null });
    const watchUrl = (id: string) => youtubeUrl(id, format);
    if (video.kind === "image") return { state: "failed", retryable: false, message: "YouTube không nhận đăng ảnh qua API." };
    const meta = ytMetadata(post, scheduleAt);
    if (!meta.snippet.title.trim()) return { state: "failed", retryable: false, message: "YouTube cần tiêu đề." };
    let init: Response;
    try {
      init = await f(UPLOAD, {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json; charset=UTF-8",
          "x-upload-content-length": String(file.size),
          "x-upload-content-type": file.mime,
        },
        body: JSON.stringify(meta),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      return networkFail("YouTube");
    }
    if (!init.ok) return ytFailure(init.status, await readJsonSafe<YtError>(init));
    const location = init.headers.get("location");
    if (!location) return { state: "failed", retryable: true, message: "YouTube không mở được phiên tải lên, sẽ thử lại." };

    let offset = 0;
    for (let guard = 0; guard < 10_000 && offset < file.size; guard++) {
      const end = Math.min(offset + YT_CHUNK, file.size);
      const chunk = await file.read(offset, end);
      let res: Response;
      try {
        res = await f(location, {
          method: "PUT",
          headers: { authorization: `Bearer ${accessToken}`, "content-length": String(chunk.byteLength), "content-range": `bytes ${offset}-${end - 1}/${file.size}` },
          body: chunk as unknown as BodyInit,
          signal: AbortSignal.timeout(120_000),
        });
      } catch {
        return networkFail("YouTube");
      }
      if (res.status === 308) {
        const range = res.headers.get("range");
        const m = range ? /bytes=0-(\d+)/.exec(range) : null;
        offset = m ? Number(m[1]) + 1 : end;
        continue;
      }
      if (res.ok) {
        const video = await readJsonSafe<{ id?: string; status?: { privacyStatus?: string; publishAt?: string } }>(res);
        if (!video?.id) return { state: "failed", retryable: false, message: "YouTube không trả mã video." };
        const forcedPrivate = !scheduleAt && meta.status.privacyStatus !== "private" && video.status?.privacyStatus === "private";
        let coverNote: string | null = null;
        if (cover) {
          const bytes = await cover().catch(() => null);
          if (bytes) {
            await waitYoutubeProcessed(video.id, accessToken, f);
            coverNote = await setYoutubeThumbnail(video.id, bytes, accessToken, f);
          } else coverNote = "Không đọc được ảnh bìa đã chọn, YouTube dùng ảnh tự động.";
        }
        const yo = YoutubeOptions.parse(post.options ?? {});
        const playlistNote = yo.playlistId ? await addToYoutubePlaylist(video.id, yo.playlistId, accessToken, f) : null;
        // Video hẹn giờ còn riêng tư tới giờ hẹn nên chưa bình luận được.
        const commentNote = yo.next?.comment
          ? scheduleAt
            ? "Bình luận có link chưa đăng vì video còn riêng tư tới giờ hẹn. Hãy tự đăng bình luận sau khi video công khai."
            : await postNextComment(video.id, yo.next, accessToken, f)
          : null;
        if (scheduleAt)
          return {
            state: "scheduled",
            remoteId: video.id,
            url: watchUrl(video.id),
            publishRef: video.id,
            notice: joinNotice(
              // App chưa được Google xác minh: YouTube khoá video ở chế độ riêng tư và bỏ giờ hẹn.
              video.status && !video.status.publishAt
                ? "YouTube chưa nhận giờ hẹn (app chưa được Google xác minh nên video bị để riêng tư). Hãy đặt giờ công khai trong YouTube Studio."
                : null,
              coverNote,
              playlistNote,
              commentNote,
            ),
          };
        return {
          state: "published",
          remoteId: video.id,
          url: watchUrl(video.id),
          notice: joinNotice(
            forcedPrivate ? "YouTube để video ở chế độ riêng tư vì app chưa được Google xác minh. Bạn có thể đổi sang công khai trong YouTube Studio." : null,
            coverNote,
            playlistNote,
            commentNote,
          ),
        };
      }
      return ytFailure(res.status, await readJsonSafe<YtError>(res));
    }
    return { state: "failed", retryable: true, message: "Tải video lên YouTube chưa xong, sẽ thử lại." };
  },
  async checkStatus({ post, accessToken, f = fetch }) {
    const id = post.publish_ref;
    if (!id) return { state: "failed", retryable: false, message: "Thiếu mã video YouTube." };
    try {
      const res = await f(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(id)}`, {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const r = ytFailure(res.status, await readJsonSafe<YtError>(res));
        // Lỗi khi hỏi trạng thái không bao giờ được làm mất video đã tải lên.
        return r.state === "failed" ? { ...r, retryable: true, publishRef: id } : r;
      }
      const json = await readJsonSafe<{ items?: { status?: { privacyStatus?: string; publishAt?: string } }[] }>(res);
      return ytScheduledState(id, json?.items?.[0] ?? null, Date.now(), post.remote_url?.startsWith("https://www.youtube.com/") ? post.remote_url : shortsUrl(id));
    } catch {
      return { state: "processing", publishRef: id };
    }
  },
  async reschedule({ ref, at, post, accessToken, f = fetch }) {
    const o = YoutubeOptions.parse(post.options ?? {});
    try {
      const res = await f("https://www.googleapis.com/youtube/v3/videos?part=status", {
        method: "PUT",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ id: ref, status: { privacyStatus: "private", publishAt: new Date(at).toISOString(), selfDeclaredMadeForKids: o.madeForKids } }),
        signal: AbortSignal.timeout(30_000),
      });
      return remoteError(res.status, "reschedule");
    } catch {
      return "Không kết nối được YouTube để đổi giờ hẹn.";
    }
  },
  async remove({ ref, accessToken, f = fetch }) {
    try {
      const res = await f(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(ref)}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(30_000),
      });
      return res.status === 404 ? null : remoteError(res.status, "remove");
    } catch {
      return "Không kết nối được YouTube để xoá video đã hẹn.";
    }
  },
  async fetchStats({ posts, accessToken, f = fetch }) {
    const out = new Map<string, { views?: number; likes?: number; comments?: number }>();
    const ids = posts.map((p) => p.remote_id).filter((x): x is string => !!x);
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      try {
        const res = await f(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${batch.map(encodeURIComponent).join(",")}`, {
          headers: { authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) continue;
        const json = await readJsonSafe<{ items?: { id: string; statistics?: Record<string, string> }[] }>(res);
        for (const it of json?.items ?? [])
          out.set(it.id, { views: count(it.statistics?.viewCount), likes: count(it.statistics?.likeCount), comments: count(it.statistics?.commentCount) });
      } catch {
        /* lượt sau thử lại */
      }
    }
    return out;
  },
};

export type { Fetch };
