import { LIMITS, TiktokOptions, composeCaption, coverOf, type TiktokPrivacy } from "../types";
import { count, networkFail, rawErr, readJsonSafe, type Fetch, type PublishResult, type Publisher } from "./types";

/**
 * TikTok Content Posting API, Direct Post: hỏi `creator_info` (quyền xem được phép, thời lượng tối đa, cờ tắt bình luận/duet/stitch)
 * → `video/init` với PULL_FROM_URL (TikTok tự tải qua link proxy trên tên miền Cerno đã xác minh; hướng dẫn của TikTok yêu cầu vậy với file
 * nằm trên máy chủ) → theo dõi `status/fetch`. Site không có địa chỉ https (chạy ở máy) thì FILE_UPLOAD, PUT từng đoạn. App chưa audit: chỉ được `SELF_ONLY` và tài khoản phải để riêng tư.
 */
const API = "https://open.tiktokapis.com/v2";
export const TT_CHUNK = 10 * 1024 * 1024;

export interface CreatorInfo {
  avatarUrl: string | null;
  username: string | null;
  nickname: string | null;
  privacyOptions: TiktokPrivacy[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxDurationSec: number | null;
}

interface TtEnvelope<T> {
  data?: T;
  error?: { code?: string; message?: string; log_id?: string };
}

/** Lỗi TikTok theo `error.code` (hàm thuần). */
export function ttFailure(status: number, code: string | undefined, message: string | undefined, publishRef?: string | null): PublishResult {
  const ref = publishRef ?? null;
  const c = code ?? "";
  const raw = rawErr("tiktok", status, c, message);
  if (c === "access_token_invalid" || c === "scope_not_authorized" || status === 401)
    return c === "scope_not_authorized"
      ? { state: "failed", retryable: false, message: "TikTok chưa cấp quyền đăng video. Hãy kết nối lại TikTok." + raw, publishRef: ref }
      : { state: "failed", retryable: true, auth: true, message: "Phiên TikTok hết hạn, đang làm mới.", publishRef: ref };
  if (c === "unaudited_client_can_only_post_to_private_accounts")
    return { state: "failed", retryable: false, message: "App Cerno chưa được TikTok duyệt: chỉ đăng được khi tài khoản TikTok để RIÊNG TƯ và chọn quyền xem 'Chỉ mình tôi'." + raw, publishRef: ref };
  if (c === "url_ownership_unverified")
    return { state: "failed", retryable: false, message: "TikTok chưa xác minh tên miền của Cerno. Quản trị cần xác minh tên miền trong TikTok Developer." + raw, publishRef: ref };
  if (c === "privacy_level_option_mismatch")
    return { state: "failed", retryable: false, message: "Quyền xem đã chọn không còn hợp lệ với tài khoản TikTok này. Hãy chọn lại." + raw, publishRef: ref };
  if (c === "spam_risk_too_many_posts" || c === "spam_risk_user_banned_from_posting")
    return c === "spam_risk_too_many_posts"
      ? { state: "failed", retryable: true, message: "TikTok báo đã đăng quá nhiều bài hôm nay, sẽ thử lại sau.", publishRef: ref }
      : { state: "failed", retryable: false, message: "Tài khoản TikTok đang bị chặn đăng bài." + raw, publishRef: ref };
  if (c === "rate_limit_exceeded" || status === 429 || status >= 500)
    return { state: "failed", retryable: true, message: "TikTok đang bận hoặc lỗi tạm thời, sẽ thử lại.", publishRef: ref };
  return { state: "failed", retryable: false, message: `TikTok từ chối video${message ? `: ${message.slice(0, 200)}` : "."}${raw}`, publishRef: ref };
}

/** Khung hình làm ảnh bìa TikTok: khung người dùng chọn (kẹp trong độ dài video), mặc định giây thứ 1. */
export function coverTimestamp(options: Record<string, unknown> | null | undefined, durationSec: number | null): number {
  const t = coverOf(options)?.timeMs;
  if (t === undefined) return 1000;
  const max = durationSec && durationSec > 0 ? Math.max(0, Math.floor(durationSec * 1000) - 100) : t;
  return Math.max(0, Math.min(t, max));
}

/** Chia đoạn theo quy tắc của TikTok: đoạn 5–64 MB, đoạn cuối gộp phần dư (tới 128 MB); file < 2 đoạn gửi một lần. */
export function planChunks(size: number, chunk = TT_CHUNK): { chunkSize: number; total: number } {
  // Chỉ một đoạn thì chunk_size phải bằng đúng dung lượng video, không thì TikTok báo "The chunk size is invalid".
  if (size < 2 * chunk) return { chunkSize: size, total: 1 };
  return { chunkSize: chunk, total: Math.floor(size / chunk) };
}

async function ttPost<T>(url: string, token: string, body: unknown, f: Fetch): Promise<{ res: Response; json: TtEnvelope<T> | null }> {
  const res = await f(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(30_000),
  });
  return { res, json: await readJsonSafe<TtEnvelope<T>>(res) };
}

const ok = (json: TtEnvelope<unknown> | null) => !json?.error?.code || json.error.code === "ok";

export async function creatorInfo(accessToken: string, f: Fetch = fetch): Promise<CreatorInfo | { error: string }> {
  try {
    const { res, json } = await ttPost<{
      creator_avatar_url?: string;
      creator_username?: string;
      creator_nickname?: string;
      privacy_level_options?: string[];
      comment_disabled?: boolean;
      duet_disabled?: boolean;
      stitch_disabled?: boolean;
      max_video_post_duration_sec?: number;
    }>(`${API}/post/publish/creator_info/query/`, accessToken, {}, f);
    if (!res.ok || !ok(json) || !json?.data) {
      const r = ttFailure(res.status, json?.error?.code, json?.error?.message);
      return { error: r.state === "failed" ? r.message : "TikTok từ chối yêu cầu." };
    }
    const d = json.data;
    return {
      avatarUrl: d.creator_avatar_url ?? null,
      username: d.creator_username ?? null,
      nickname: d.creator_nickname ?? null,
      privacyOptions: (d.privacy_level_options ?? []).filter((x): x is TiktokPrivacy =>
        ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"].includes(x),
      ),
      commentDisabled: !!d.comment_disabled,
      duetDisabled: !!d.duet_disabled,
      stitchDisabled: !!d.stitch_disabled,
      maxDurationSec: Number(d.max_video_post_duration_sec) > 0 ? Number(d.max_video_post_duration_sec) : null,
    };
  } catch {
    return { error: "Không kết nối được tới TikTok, thử lại sau." };
  }
}

export const tiktokPublisher: Publisher = {
  platform: "tiktok",
  async publish({ post, video, file, extra, accessToken, f = fetch }) {
    if (!post.consent_at) return { state: "failed", retryable: false, message: "Chưa có sự đồng ý gửi nội dung lên TikTok." };
    const o = TiktokOptions.safeParse(post.options ?? {});
    if (!o.success || !o.data.privacy_level) return { state: "failed", retryable: false, message: "Chưa chọn ai được xem video trên TikTok." };
    const info = await creatorInfo(accessToken, f);
    if ("error" in info) return { state: "failed", retryable: true, message: info.error };
    if (!info.privacyOptions.includes(o.data.privacy_level))
      return { state: "failed", retryable: false, message: "Quyền xem đã chọn không có trong lựa chọn TikTok cho phép (app chưa duyệt chỉ cho 'Chỉ mình tôi')." };
    if (video.kind === "image") {
      const urls = await Promise.all([file, ...(extra ?? [])].map((x) => (x.publicUrl ? x.publicUrl().catch(() => null) : null)));
      return publishPhoto(post, o.data, info, urls.every((u): u is string => !!u) ? urls : null, accessToken, f);
    }
    if (info.maxDurationSec && video.duration_sec && video.duration_sec > info.maxDurationSec)
      return { state: "failed", retryable: false, message: `Video dài ${Math.round(video.duration_sec)} giây, TikTok chỉ cho tài khoản này tối đa ${info.maxDurationSec} giây.` };

    const plan = planChunks(file.size);
    const pullUrl = (await file.publicUrl?.().catch(() => null)) ?? null;
    let publishId: string;
    let uploadUrl: string | undefined;
    try {
      const { res, json } = await ttPost<{ publish_id?: string; upload_url?: string }>(
        `${API}/post/publish/video/init/`,
        accessToken,
        {
          post_info: {
            title: composeCaption(post.caption, post.hashtags).slice(0, 2200),
            privacy_level: o.data.privacy_level,
            disable_comment: info.commentDisabled || o.data.disable_comment,
            disable_duet: info.duetDisabled || o.data.disable_duet,
            disable_stitch: info.stitchDisabled || o.data.disable_stitch,
            // TikTok chỉ cho chọn khung hình trong video (không nhận ảnh tải lên).
            video_cover_timestamp_ms: coverTimestamp(post.options, video.duration_sec),
            brand_content_toggle: o.data.brand_content_toggle,
            brand_organic_toggle: o.data.brand_organic_toggle,
          },
          source_info: pullUrl
            ? { source: "PULL_FROM_URL", video_url: pullUrl }
            : { source: "FILE_UPLOAD", video_size: file.size, chunk_size: plan.chunkSize, total_chunk_count: plan.total },
        },
        f,
      );
      if (!res.ok || !ok(json) || !json?.data?.publish_id || (!pullUrl && !json.data.upload_url)) return ttFailure(res.status, json?.error?.code, json?.error?.message);
      publishId = json.data.publish_id;
      uploadUrl = json.data.upload_url;
    } catch {
      return networkFail("TikTok");
    }

    for (let i = 0; uploadUrl && i < plan.total; i++) {
      const start = i * plan.chunkSize;
      const end = i === plan.total - 1 ? file.size : start + plan.chunkSize;
      const chunk = await file.read(start, end);
      try {
        const res = await f(uploadUrl, {
          method: "PUT",
          headers: { "content-type": file.mime || "video/mp4", "content-length": String(chunk.byteLength), "content-range": `bytes ${start}-${end - 1}/${file.size}` },
          body: chunk as unknown as BodyInit,
          signal: AbortSignal.timeout(120_000),
        });
        if (!res.ok && res.status !== 206) return ttFailure(res.status, undefined, "tải đoạn video thất bại", publishId);
      } catch {
        return { state: "failed", retryable: false, message: "Mất kết nối khi tải video lên TikTok. Bấm Thử lại để đăng lại.", publishRef: publishId };
      }
    }
    return {
      state: "processing",
      publishRef: publishId,
      notice: o.data.privacy_level === "SELF_ONLY" ? "Bài đăng ở chế độ Chỉ mình tôi. Bạn có thể đổi quyền xem trong app TikTok." : null,
    };
  },
  async checkStatus({ post, accessToken, accountId, f = fetch }) {
    const publishId = post.publish_ref;
    if (!publishId) return { state: "failed", retryable: false, message: "Thiếu mã đăng bài TikTok." };
    try {
      const { res, json } = await ttPost<{ status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>(
        `${API}/post/publish/status/fetch/`,
        accessToken,
        { publish_id: publishId },
        f,
      );
      if (!res.ok || !ok(json)) return ttFailure(res.status, json?.error?.code, json?.error?.message, publishId);
      return ttStatus(publishId, json?.data ?? null, accountId);
    } catch {
      return { state: "processing", publishRef: publishId };
    }
  },
  async fetchStats({ posts, accessToken, f = fetch }) {
    const out = new Map<string, { views?: number; likes?: number; comments?: number; shares?: number }>();
    const ids = posts.map((p) => p.remote_id).filter((x): x is string => !!x && /^\d+$/.test(x));
    for (let i = 0; i < ids.length; i += 20) {
      try {
        const { res, json } = await ttPost<{ videos?: Record<string, unknown>[] }>(
          `${API}/video/query/?fields=id,view_count,like_count,comment_count,share_count`,
          accessToken,
          { filters: { video_ids: ids.slice(i, i + 20) } },
          f,
        );
        if (!res.ok || !ok(json)) continue;
        for (const v of json?.data?.videos ?? [])
          out.set(String(v.id), { views: count(v.view_count), likes: count(v.like_count), comments: count(v.comment_count), shares: count(v.share_count) });
      } catch {
        /* lượt sau thử lại */
      }
    }
    return out;
  },
};

/** Tiêu đề bài ảnh TikTok: tiêu đề người dùng nhập, không có thì dòng đầu của caption (tối đa 90 ký tự). Hàm thuần. */
export function photoTitle(title: string, caption: string): string {
  const t = title.trim() || (caption.split("\n").find((l) => l.trim()) ?? "").replace(/#[\p{L}\p{N}_]+/gu, "").trim();
  return [...t].slice(0, LIMITS.tiktokPhotoTitle).join("");
}

/**
 * Bài ẢNH (photo mode) của TikTok: chỉ nhận PULL_FROM_URL từ tên miền/tiền tố URL đã xác minh trong TikTok Developer, nên ảnh đi qua
 * link proxy có chữ ký trên tên miền Cerno (`/api/publish/media/<mã>`). Theo dõi trạng thái bằng cùng `status/fetch` như video.
 */
async function publishPhoto(post: { title: string; caption: string; hashtags: string[] }, o: TiktokOptions, info: CreatorInfo, urls: string[] | null, accessToken: string, f: Fetch): Promise<PublishResult> {
  if (!urls) return { state: "failed", retryable: false, message: "Máy chủ chưa có địa chỉ https công khai (NEXT_PUBLIC_SITE_URL) nên chưa đăng được ảnh lên TikTok." };
  try {
    const { res, json } = await ttPost<{ publish_id?: string }>(
      `${API}/post/publish/content/init/`,
      accessToken,
      {
        post_info: {
          title: photoTitle(post.title, post.caption),
          description: composeCaption(post.caption, post.hashtags).slice(0, LIMITS.tiktokPhotoDescription),
          privacy_level: o.privacy_level,
          disable_comment: info.commentDisabled || o.disable_comment,
          auto_add_music: true,
          brand_content_toggle: o.brand_content_toggle,
          brand_organic_toggle: o.brand_organic_toggle,
        },
        source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: urls },
        post_mode: "DIRECT_POST",
        media_type: "PHOTO",
      },
      f,
    );
    if (!res.ok || !ok(json) || !json?.data?.publish_id) return ttFailure(res.status, json?.error?.code, json?.error?.message);
    return {
      state: "processing",
      publishRef: json.data.publish_id,
      notice: o.privacy_level === "SELF_ONLY" ? "Bài đăng ở chế độ Chỉ mình tôi. Bạn có thể đổi quyền xem trong app TikTok." : null,
    };
  } catch {
    return networkFail("TikTok");
  }
}

/** Trạng thái đăng TikTok → kết quả (hàm thuần). */
export function ttStatus(publishId: string, d: { status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] } | null, username?: string | null): PublishResult {
  const s = d?.status ?? "";
  if (s === "PUBLISH_COMPLETE") {
    const postId = d?.publicaly_available_post_id?.[0];
    const id = postId !== undefined ? String(postId) : publishId;
    const url = postId !== undefined && username ? `https://www.tiktok.com/@${encodeURIComponent(username)}/video/${id}` : null;
    return { state: "published", remoteId: id, url, publishRef: publishId };
  }
  if (s === "FAILED" && (d?.fail_reason === "video_pull_failed" || d?.fail_reason === "photo_pull_failed"))
    return { state: "failed", retryable: true, restart: true, message: "TikTok không tải được file từ Cerno, sẽ thử lại.", publishRef: publishId };
  if (s === "FAILED") return { state: "failed", retryable: false, message: `TikTok không đăng được video${d?.fail_reason ? ` (${d.fail_reason})` : ""}.`, publishRef: publishId };
  return { state: "processing", publishRef: publishId };
}
