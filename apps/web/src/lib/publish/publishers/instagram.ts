import { igBase } from "@/lib/oauth/instagram";
import { IG_VIDEO_MAX_SEC, IG_VIDEO_MIN_SEC, LIMITS, composeCaption, coverOf, isStory } from "../types";
import { count, networkFail, rawErr, readJsonSafe, type Fetch, type PostRow, type PublishResult, type Publisher } from "./types";

/**
 * Instagram Content Publishing API (tài khoản chuyên nghiệp liên kết Fanpage, đăng nhập bằng Facebook;
 * gọi graph.facebook.com bằng Page token, `{ig-user-id}` = mã tài khoản Instagram):
 * 1. `POST /{ig-user-id}/media` tạo "container": video → `media_type=REELS` + `video_url`; ảnh → `image_url` (JPEG). Instagram tự tải
 *    file từ link (link có chữ ký của Storage hoặc proxy trên tên miền Cerno), máy chủ Cerno không truyền byte.
 * 2. Hỏi `status_code` của container tới khi `FINISHED` (video cần vài chục giây tới vài phút).
 * 3. `POST /{ig-user-id}/media_publish?creation_id=` → mã bài → đọc `permalink`.
 * `publish_ref`: `c:<container>` khi đang xử lý, `m:<media>` khi đã đăng (không bao giờ đăng lại). Container hết hạn sau 24 giờ.
 * MỌI video lên Instagram qua API là Reels (3 giây – 15 phút). Không có hẹn giờ qua API: Cerno tự đăng đúng giờ.
 * Giới hạn: 100 bài qua API mỗi 24 giờ cho mỗi tài khoản. CHƯA thử với tài khoản Instagram thật, chỉ test với phản hồi giả.
 */
interface IgError {
  error?: { message?: string; code?: number; error_subcode?: number; is_transient?: boolean; error_user_msg?: string };
}

/** Lỗi Graph của Instagram → kết quả (hàm thuần). */
export function igFailure(status: number, json: IgError | null, publishRef?: string | null): PublishResult {
  const e = json?.error;
  const code = e?.code;
  const sub = e?.error_subcode;
  const ref = publishRef ?? null;
  const raw = rawErr("instagram", status, code && `code ${code}`, sub && `subcode ${sub}`, e?.message);
  if (code === 190 || status === 401) return { state: "failed", retryable: true, auth: true, message: "Phiên Instagram hết hạn, đang làm mới.", publishRef: ref };
  if (sub === 2207042 || code === 9 || code === 4 || code === 17 || code === 32 || code === 613 || status === 429)
    return { state: "failed", retryable: true, message: "Instagram giới hạn số bài đăng qua API (tối đa 100 bài/24 giờ), sẽ thử lại sau.", publishRef: ref };
  if (code === 10 || code === 200 || code === 3)
    return { state: "failed", retryable: false, message: "Instagram từ chối: tài khoản chưa cấp quyền đăng bài hoặc không phải tài khoản chuyên nghiệp. Hãy kết nối lại Instagram." + raw, publishRef: ref };
  if (sub === 2207026 || sub === 2207004 || sub === 2207009)
    return { state: "failed", retryable: false, message: "Instagram không nhận định dạng/kích thước file này (Reels: MP4, 3 giây – 15 phút, tối đa 1 GB; ảnh: JPEG tối đa 8 MB)." + raw, publishRef: ref };
  if (e?.is_transient || status >= 500) return { state: "failed", retryable: true, message: "Instagram đang lỗi tạm thời, sẽ thử lại.", publishRef: ref };
  const msg = e?.error_user_msg || e?.message;
  return { state: "failed", retryable: false, message: `Instagram từ chối bài đăng${msg ? `: ${String(msg).slice(0, 200)}` : "."}${raw}`, publishRef: ref };
}

/** `publish_ref` → loại + mã. */
export function igRef(ref: string | null): { kind: "container" | "media"; id: string } | null {
  const m = /^([cm]):([A-Za-z0-9_]{1,64})$/.exec(ref ?? "");
  return m ? { kind: m[1] === "c" ? "container" : "media", id: m[2]! } : null;
}

async function igGet<T>(url: string, f: Fetch): Promise<{ res: Response; json: (T & IgError) | null }> {
  const res = await f(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
  return { res, json: await readJsonSafe<T & IgError>(res) };
}

async function igPost<T>(url: string, params: Record<string, string>, f: Fetch): Promise<{ res: Response; json: (T & IgError) | null }> {
  const res = await f(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(60_000),
  });
  return { res, json: await readJsonSafe<T & IgError>(res) };
}

/** Container đã xử lý xong → xuất bản → lấy link bài. */
async function publishContainer(base: string, userId: string, containerId: string, token: string, f: Fetch): Promise<PublishResult> {
  const ref = `c:${containerId}`;
  let mediaId: string;
  try {
    const { res, json } = await igPost<{ id?: string }>(`${base}/${encodeURIComponent(userId)}/media_publish`, { creation_id: containerId, access_token: token }, f);
    if (!res.ok || !json?.id) return igFailure(res.status, json, ref);
    mediaId = json.id;
  } catch {
    return { ...(networkFail("Instagram") as Extract<PublishResult, { state: "failed" }>), publishRef: ref };
  }
  return { state: "published", remoteId: mediaId, url: await permalink(base, mediaId, token, f), publishRef: `m:${mediaId}` };
}

async function permalink(base: string, mediaId: string, token: string, f: Fetch): Promise<string | null> {
  try {
    const { res, json } = await igGet<{ permalink?: string }>(`${base}/${encodeURIComponent(mediaId)}?fields=permalink&access_token=${encodeURIComponent(token)}`, f);
    if (res.ok && json?.permalink?.startsWith("https://")) return json.permalink;
  } catch {
    /* không có link vẫn là đã đăng */
  }
  return null;
}

/** Hỏi trạng thái container; xong thì xuất bản. */
async function advance(base: string, userId: string, containerId: string, token: string, f: Fetch): Promise<PublishResult> {
  const ref = `c:${containerId}`;
  try {
    const { res, json } = await igGet<{ status_code?: string; status?: string }>(`${base}/${encodeURIComponent(containerId)}?fields=status_code,status&access_token=${encodeURIComponent(token)}`, f);
    if (!res.ok) return igFailure(res.status, json, ref);
    const st = json?.status_code;
    if (st === "FINISHED") return publishContainer(base, userId, containerId, token, f);
    if (st === "PUBLISHED") return { state: "failed", retryable: false, message: "Instagram báo container đã được đăng nhưng Cerno không có mã bài. Hãy kiểm tra trên Instagram.", publishRef: ref };
    // Hết hạn (quá 24 giờ chưa đăng): bỏ container cũ để lần thử lại tạo container mới.
    if (st === "EXPIRED") return { state: "failed", retryable: true, restart: true, message: "Phiên tải lên Instagram đã hết hạn, sẽ tải lại.", publishRef: null };
    if (st === "ERROR") return { state: "failed", retryable: false, message: `Instagram không xử lý được file${json?.status ? `: ${String(json.status).slice(0, 200)}` : "."}`, publishRef: ref };
    return { state: "processing", publishRef: ref };
  } catch {
    return { state: "processing", publishRef: ref };
  }
}

export const instagramPublisher: Publisher = {
  platform: "instagram",
  async publish({ post, video, file, extra = [], accessToken, accountId, env, f = fetch }) {
    if (!accountId) return { state: "failed", retryable: false, message: "Chưa chọn tài khoản Instagram." };
    const base = igBase(env);
    const image = video.kind === "image";
    const story = isStory(post.options);
    if (!image && !story && video.duration_sec !== null && (video.duration_sec < IG_VIDEO_MIN_SEC || video.duration_sec > IG_VIDEO_MAX_SEC + 0.5))
      return { state: "failed", retryable: false, message: "Instagram chỉ nhận video từ 3 giây tới 15 phút." };
    const caption = composeCaption(post.caption, post.hashtags).slice(0, LIMITS.instagramCaption);
    let url: string;
    try {
      url = await file.signedUrl();
    } catch {
      return { state: "failed", retryable: true, message: "Không tạo được link tải file cho Instagram, sẽ thử lại." };
    }
    const params: Record<string, string> = { caption, access_token: accessToken };
    if (story) {
      // Story: không có caption; ảnh hoặc video dọc (video qua `video_url`, xử lý vài chục giây).
      delete params.caption;
      params.media_type = "STORIES";
      params[image ? "image_url" : "video_url"] = url;
    } else if (image && extra.length) {
      // Carousel: mỗi ảnh một container con (`is_carousel_item`), rồi container cha `CAROUSEL` mang caption.
      const ids: string[] = [];
      try {
        const urls = [url, ...(await Promise.all(extra.map((e) => e.signedUrl())))];
        for (const u of urls) {
          const { res, json } = await igPost<{ id?: string }>(`${base}/${encodeURIComponent(accountId)}/media`, { image_url: u, is_carousel_item: "true", access_token: accessToken }, f);
          if (!res.ok || !json?.id) return igFailure(res.status, json);
          ids.push(json.id);
        }
      } catch {
        return networkFail("Instagram");
      }
      params.media_type = "CAROUSEL";
      params.children = ids.join(",");
    } else if (image) params.image_url = url;
    else {
      params.media_type = "REELS";
      params.video_url = url;
      params.share_to_feed = "true";
      const t = coverOf(post.options)?.timeMs;
      if (t !== undefined) params.thumb_offset = String(t);
    }
    let containerId: string;
    try {
      const { res, json } = await igPost<{ id?: string }>(`${base}/${encodeURIComponent(accountId)}/media`, params, f);
      if (!res.ok || !json?.id) return igFailure(res.status, json);
      containerId = json.id;
    } catch {
      return networkFail("Instagram");
    }
    // Ảnh thường xử lý xong ngay: thử xuất bản luôn. Video thì để lượt hỏi trạng thái sau.
    if (image) return advance(base, accountId, containerId, accessToken, f);
    return { state: "processing", publishRef: `c:${containerId}` };
  },
  async checkStatus({ post, accessToken, accountId, env, f = fetch }) {
    const r = igRef(post.publish_ref);
    if (!r) return { state: "failed", retryable: true, restart: true, message: "Thiếu mã bài Instagram, sẽ tải lại.", publishRef: null };
    const base = igBase(env);
    if (r.kind === "media") return { state: "published", remoteId: r.id, url: post.remote_url ?? (await permalink(base, r.id, accessToken, f)), publishRef: post.publish_ref };
    if (!accountId) return { state: "failed", retryable: false, message: "Chưa chọn tài khoản Instagram." };
    return advance(base, accountId, r.id, accessToken, f);
  },
  async fetchStats({ posts, accessToken, env, f = fetch }) {
    const out = new Map<string, { views?: number; likes?: number; comments?: number }>();
    for (const p of posts as PostRow[]) {
      if (!p.remote_id) continue;
      try {
        // Lượt thích + bình luận có sẵn với quyền cơ bản; lượt xem cần quyền insights (chưa xin).
        const { res, json } = await igGet<{ like_count?: number; comments_count?: number }>(
          `${igBase(env)}/${encodeURIComponent(p.remote_id)}?fields=like_count,comments_count&access_token=${encodeURIComponent(accessToken)}`,
          f,
        );
        if (!res.ok) continue;
        out.set(p.remote_id, { likes: count(json?.like_count), comments: count(json?.comments_count) });
      } catch {
        /* lượt sau thử lại */
      }
    }
    return out;
  },
};
