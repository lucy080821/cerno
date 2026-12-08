import { YoutubeOptions, composeCaption } from "../types";
import { count, joinNotice, networkFail, readJsonSafe, type Fetch, type PostRow, type PublishResult, type Publisher } from "./types";

/**
 * YouTube Data API v3, tải lên kiểu resumable (`videos.insert`, 1.600 đơn vị hạn mức/lần): mở phiên kèm thông tin video → PUT từng đoạn
 * 8 MB (`Content-Range`) → nhận id video. Shorts = video dọc ngắn; YouTube tự xếp vào Shorts, không cần cờ riêng.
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

export function ytMetadata(post: PostRow) {
  const o = YoutubeOptions.parse(post.options ?? {});
  const tags = [...new Set([...o.tags, ...post.hashtags.map((h) => h.replace(/^#/, ""))])].filter(Boolean).slice(0, 30);
  return {
    snippet: {
      title: post.title.slice(0, 100),
      description: composeCaption(post.caption, post.hashtags).slice(0, 5000),
      tags,
      categoryId: o.categoryId,
    },
    status: { privacyStatus: o.privacy, selfDeclaredMadeForKids: o.madeForKids },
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

export const youtubePublisher: Publisher = {
  platform: "youtube",
  async publish({ post, file, accessToken, cover, f = fetch }) {
    const meta = ytMetadata(post);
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
        const video = await readJsonSafe<{ id?: string; status?: { privacyStatus?: string } }>(res);
        if (!video?.id) return { state: "failed", retryable: false, message: "YouTube không trả mã video." };
        const forcedPrivate = meta.status.privacyStatus !== "private" && video.status?.privacyStatus === "private";
        let coverNote: string | null = null;
        if (cover) {
          const bytes = await cover().catch(() => null);
          coverNote = bytes ? await setYoutubeThumbnail(video.id, bytes, accessToken, f) : "Không đọc được ảnh bìa đã chọn, YouTube dùng ảnh tự động.";
        }
        const playlistId = YoutubeOptions.parse(post.options ?? {}).playlistId;
        const playlistNote = playlistId ? await addToYoutubePlaylist(video.id, playlistId, accessToken, f) : null;
        return {
          state: "published",
          remoteId: video.id,
          url: `https://www.youtube.com/shorts/${video.id}`,
          notice: joinNotice(
            forcedPrivate ? "YouTube để video ở chế độ riêng tư vì app chưa được Google xác minh. Bạn có thể đổi sang công khai trong YouTube Studio." : null,
            coverNote,
            playlistNote,
          ),
        };
      }
      return ytFailure(res.status, await readJsonSafe<YtError>(res));
    }
    return { state: "failed", retryable: true, message: "Tải video lên YouTube chưa xong, sẽ thử lại." };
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
