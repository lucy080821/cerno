import { LinkedinOptions, composeCaption } from "../types";
import { networkFail, rawErr, readJsonSafe, type Fetch, type PostRow, type PublishResult, type Publisher, type VideoSource } from "./types";

/**
 * LinkedIn Posts API (đăng lên TRANG CÁ NHÂN, tác giả `urn:li:person:<sub>`), API có phiên bản (`LinkedIn-Version: yyyymm`).
 * - Video: `videos?action=initializeUpload` → PUT từng phần (LinkedIn chia sẵn, ~4 MB) → `finalizeUpload` → chờ video AVAILABLE → tạo bài.
 *   Video cần LinkedIn xử lý nên lần đăng đầu trả "processing" với `publish_ref = v:<urn video>`; lượt hỏi trạng thái tạo bài khi xong.
 * - Ảnh: `images?action=initializeUpload` → PUT ảnh → tạo bài (ảnh chưa sẵn sàng thì `i:<urn ảnh>` rồi tạo bài ở lượt sau).
 * - Bài đã tạo: `publish_ref = p:<urn bài>`, không bao giờ tạo lại.
 * LinkedIn KHÔNG có hẹn giờ qua API: Cerno tự đăng đúng giờ. Không có số liệu bài cho trang cá nhân (cần quyền đặc biệt).
 * CHƯA thử với tài khoản LinkedIn thật, chỉ test bằng phản hồi giả.
 */
const API = "https://api.linkedin.com/rest";
/** Phiên bản API mặc định (LinkedIn ngừng mỗi phiên bản sau khoảng một năm: đổi bằng LINKEDIN_API_VERSION). */
export const LI_DEFAULT_VERSION = "202611";
export const LI_VIDEO_MIN_SEC = 3;
export const LI_VIDEO_MAX_SEC = 30 * 60;

export const liVersion = (env: Record<string, string | undefined>) => (/^\d{6}$/.test(env.LINKEDIN_API_VERSION ?? "") ? env.LINKEDIN_API_VERSION! : LI_DEFAULT_VERSION);
const headers = (token: string, env: Record<string, string | undefined>, json = true): Record<string, string> => ({
  authorization: `Bearer ${token}`,
  "LinkedIn-Version": liVersion(env),
  "X-Restli-Protocol-Version": "2.0.0",
  ...(json ? { "content-type": "application/json" } : {}),
});

interface LiError {
  message?: string;
  status?: number;
  code?: string;
  serviceErrorCode?: number;
}

/** Lỗi LinkedIn → kết quả (hàm thuần). */
export function liFailure(status: number, json: LiError | null, publishRef?: string | null): PublishResult {
  const ref = publishRef ?? null;
  const msg = json?.message ?? "";
  const raw = rawErr("linkedin", status, json?.code, json?.serviceErrorCode, msg);
  if (status === 401) return { state: "failed", retryable: true, auth: true, message: "Phiên LinkedIn hết hạn, đang làm mới.", publishRef: ref };
  if (status === 403) return { state: "failed", retryable: false, message: "LinkedIn từ chối: tài khoản chưa cấp quyền đăng bài. Hãy kết nối lại LinkedIn." + raw, publishRef: ref };
  if (status === 426 || /version/i.test(msg) && status === 400)
    return { state: "failed", retryable: false, message: "Phiên bản API LinkedIn đã cũ. Quản trị cần cập nhật LINKEDIN_API_VERSION." + raw, publishRef: ref };
  if (status === 422 && /duplicate/i.test(msg)) return { state: "failed", retryable: false, message: "LinkedIn từ chối vì bài trùng nội dung với bài vừa đăng." + raw, publishRef: ref };
  if (status === 429) return { state: "failed", retryable: true, message: "LinkedIn giới hạn số lần đăng trong ngày, sẽ thử lại sau.", publishRef: ref };
  if (status >= 500) return { state: "failed", retryable: true, message: "LinkedIn đang lỗi tạm thời, sẽ thử lại.", publishRef: ref };
  return { state: "failed", retryable: false, message: `LinkedIn từ chối bài đăng${msg ? `: ${msg.slice(0, 200)}` : "."}${raw}`, publishRef: ref };
}

/**
 * Chữ bài đăng theo "little text format" của LinkedIn: ký tự đặc biệt phải thoát bằng `\`, nếu không LinkedIn có thể bỏ mất chữ.
 * Hashtag `#từ` đổi thành mẫu `{hashtag|\#|từ}` để thành hashtag thật. Hàm thuần.
 */
export function littleText(caption: string, hashtags: string[]): string {
  const text = composeCaption(caption, hashtags);
  const esc = (s: string) => s.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`);
  let out = "";
  let last = 0;
  const re = /(^|[\s(])#([\p{L}\p{N}_]+)/gu;
  for (const m of text.matchAll(re)) {
    const at = m.index! + m[1]!.length;
    out += esc(text.slice(last, at));
    out += `{hashtag|\\#|${esc(m[2]!)}}`;
    last = at + 1 + m[2]!.length;
  }
  out += esc(text.slice(last));
  return out.slice(0, 3000);
}

export const postUrl = (urn: string) => `https://www.linkedin.com/feed/update/${urn}/`;

async function createPost(args: { post: PostRow; author: string; media: string; title?: string; token: string; env: Record<string, string | undefined>; f: Fetch }): Promise<PublishResult> {
  const { post, author, media, token, env, f } = args;
  const o = LinkedinOptions.safeParse(post.options ?? {});
  const body = {
    author: `urn:li:person:${author}`,
    commentary: littleText(post.caption, post.hashtags),
    visibility: o.success ? o.data.visibility : "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    content: media.includes(",")
      ? { multiImage: { images: media.split(",").map((id) => ({ id })) } }
      : { media: { id: media, ...(args.title ? { title: args.title.slice(0, 200) } : {}) } },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
  let res: Response;
  try {
    res = await f(`${API}/posts`, { method: "POST", headers: headers(token, env), body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  } catch {
    return { ...(networkFail("LinkedIn") as Extract<PublishResult, { state: "failed" }>), publishRef: post.publish_ref };
  }
  if (!res.ok) return liFailure(res.status, await readJsonSafe<LiError>(res), post.publish_ref);
  const urn = res.headers.get("x-restli-id") ?? res.headers.get("x-linkedin-id");
  if (!urn) return { state: "failed", retryable: false, message: "LinkedIn đã nhận bài nhưng không trả mã bài. Hãy kiểm tra trên trang LinkedIn của bạn trước khi thử lại.", publishRef: post.publish_ref };
  return { state: "published", remoteId: urn, url: postUrl(urn), publishRef: `p:${urn}` };
}

interface Instruction {
  uploadUrl?: string;
  firstByte?: number;
  lastByte?: number;
}

async function uploadVideo(args: { file: VideoSource; author: string; token: string; env: Record<string, string | undefined>; cover?: (() => Promise<Uint8Array | null>) | null; f: Fetch }): Promise<{ urn: string; notice: string | null } | PublishResult> {
  const { file, author, token, env, f } = args;
  let urn: string;
  let parts: Instruction[];
  let uploadToken: string;
  let thumbUrl: string | null;
  try {
    const res = await f(`${API}/videos?action=initializeUpload`, {
      method: "POST",
      headers: headers(token, env),
      body: JSON.stringify({ initializeUploadRequest: { owner: `urn:li:person:${author}`, fileSizeBytes: file.size, uploadCaptions: false, uploadThumbnail: !!args.cover } }),
      signal: AbortSignal.timeout(30_000),
    });
    const json = await readJsonSafe<{ value?: { video?: string; uploadInstructions?: Instruction[]; uploadToken?: string; thumbnailUploadUrl?: string } } & LiError>(res);
    if (!res.ok || !json?.value?.video || !json.value.uploadInstructions?.length) return liFailure(res.status, json);
    urn = json.value.video;
    parts = json.value.uploadInstructions;
    uploadToken = json.value.uploadToken ?? "";
    thumbUrl = json.value.thumbnailUploadUrl ?? null;
  } catch {
    return networkFail("LinkedIn");
  }
  const etags: string[] = [];
  for (const p of parts) {
    const start = Number(p.firstByte ?? 0);
    const end = Number(p.lastByte ?? file.size - 1) + 1;
    if (!p.uploadUrl || !(end > start) || end > file.size) return { state: "failed", retryable: true, message: "LinkedIn trả hướng dẫn tải lên không hợp lệ, sẽ thử lại." };
    try {
      const res = await f(p.uploadUrl, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: (await file.read(start, end)) as unknown as BodyInit, signal: AbortSignal.timeout(180_000) });
      const etag = res.headers.get("etag");
      if (!res.ok || !etag) return liFailure(res.ok ? 500 : res.status, null);
      etags.push(etag);
    } catch {
      return networkFail("LinkedIn");
    }
  }
  let notice: string | null = null;
  if (thumbUrl && args.cover) {
    const bytes = await args.cover().catch(() => null);
    const ok = bytes
      ? await f(thumbUrl, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: bytes as unknown as BodyInit, signal: AbortSignal.timeout(60_000) })
          .then((r) => r.ok)
          .catch(() => false)
      : false;
    if (!ok) notice = "Chưa đặt được ảnh bìa trên LinkedIn, LinkedIn dùng ảnh tự động.";
  }
  try {
    const res = await f(`${API}/videos?action=finalizeUpload`, {
      method: "POST",
      headers: headers(token, env),
      body: JSON.stringify({ finalizeUploadRequest: { video: urn, uploadToken, uploadedPartIds: etags } }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return liFailure(res.status, await readJsonSafe<LiError>(res));
  } catch {
    return networkFail("LinkedIn");
  }
  return { urn, notice };
}

/** Trạng thái video/ảnh trên LinkedIn: ready | waiting | failed. */
async function mediaStatus(kind: "videos" | "images", urn: string, token: string, env: Record<string, string | undefined>, f: Fetch): Promise<"ready" | "waiting" | "failed" | "error"> {
  try {
    const res = await f(`${API}/${kind}/${encodeURIComponent(urn)}`, { headers: headers(token, env, false), signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return res.status === 404 ? "failed" : "error";
    const j = await readJsonSafe<{ status?: string }>(res);
    return mediaState(j?.status);
  } catch {
    return "error";
  }
}

/** Nhiều ảnh: sẵn sàng khi mọi ảnh sẵn sàng; một ảnh hỏng là hỏng; còn lại đợi (lỗi mạng cũng đợi). */
async function imagesState(urns: string[], token: string, env: Record<string, string | undefined>, f: Fetch): Promise<"ready" | "waiting" | "failed" | "error"> {
  const all = await Promise.all(urns.map((u) => mediaStatus("images", u, token, env, f)));
  if (all.includes("failed")) return "failed";
  return all.every((x) => x === "ready") ? "ready" : "waiting";
}

/** Hàm thuần: chuỗi trạng thái của LinkedIn → ready | waiting | failed. */
export function mediaState(status: string | undefined): "ready" | "waiting" | "failed" {
  if (status === "AVAILABLE") return "ready";
  if (status === "PROCESSING_FAILED" || status === "FAILED") return "failed";
  return "waiting";
}

export const linkedinPublisher: Publisher = {
  platform: "linkedin",
  async publish({ post, video, file, extra = [], accessToken, accountId, cover, env, f = fetch }) {
    if (!accountId) return { state: "failed", retryable: false, message: "Chưa chọn tài khoản LinkedIn." };
    if (video.kind === "image") {
      // Một ảnh hoặc carousel (`multiImage`): tải từng ảnh lên, `i:<urn>,<urn>...` đợi tới khi mọi ảnh sẵn sàng rồi mới tạo bài.
      const urns: string[] = [];
      for (const src of [file, ...extra]) {
        try {
          const res = await f(`${API}/images?action=initializeUpload`, {
            method: "POST",
            headers: headers(accessToken, env),
            body: JSON.stringify({ initializeUploadRequest: { owner: `urn:li:person:${accountId}` } }),
            signal: AbortSignal.timeout(30_000),
          });
          const json = await readJsonSafe<{ value?: { uploadUrl?: string; image?: string } } & LiError>(res);
          if (!res.ok || !json?.value?.uploadUrl || !json.value.image) return liFailure(res.status, json);
          urns.push(json.value.image);
          const up = await f(json.value.uploadUrl, { method: "PUT", headers: { "content-type": src.mime || "image/jpeg" }, body: (await src.read(0, src.size)) as unknown as BodyInit, signal: AbortSignal.timeout(120_000) });
          if (!up.ok) return liFailure(up.status, null);
        } catch {
          return networkFail("LinkedIn");
        }
      }
      const media = urns.join(",");
      const st = await imagesState(urns, accessToken, env, f);
      if (st === "failed") return { state: "failed", retryable: true, message: "LinkedIn không xử lý được ảnh, sẽ thử lại." };
      if (st !== "ready") return { state: "processing", publishRef: `i:${media}` };
      return createPost({ post: { ...post, publish_ref: `i:${media}` }, author: accountId, media, token: accessToken, env, f });
    }
    const sec = Number(video.duration_sec);
    if (sec && sec < LI_VIDEO_MIN_SEC) return { state: "failed", retryable: false, message: `LinkedIn chỉ nhận video dài từ ${LI_VIDEO_MIN_SEC} giây.` };
    if (sec && sec > LI_VIDEO_MAX_SEC) return { state: "failed", retryable: false, message: "LinkedIn chỉ nhận video dài tối đa 30 phút." };
    const up = await uploadVideo({ file, author: accountId, token: accessToken, env, cover, f });
    if ("state" in up) return up;
    return { state: "processing", publishRef: `v:${up.urn}`, notice: up.notice };
  },
  async checkStatus({ post, accessToken, accountId, env, f = fetch }) {
    const ref = post.publish_ref ?? "";
    if (ref.startsWith("p:")) {
      const urn = ref.slice(2);
      return { state: "published", remoteId: urn, url: postUrl(urn), publishRef: ref };
    }
    const kind = ref.startsWith("v:") ? "videos" : ref.startsWith("i:") ? "images" : null;
    if (!kind || !accountId) return { state: "failed", retryable: false, message: "Thiếu mã bài LinkedIn." };
    const urn = ref.slice(2);
    const st = kind === "images" ? await imagesState(urn.split(","), accessToken, env, f) : await mediaStatus(kind, urn, accessToken, env, f);
    if (st === "error" || st === "waiting") return { state: "processing", publishRef: ref };
    if (st === "failed") return { state: "failed", retryable: false, message: kind === "videos" ? "LinkedIn không xử lý được video." : "LinkedIn không xử lý được ảnh.", publishRef: ref };
    return createPost({ post, author: accountId, media: urn, title: kind === "videos" ? post.title : undefined, token: accessToken, env, f });
  },
};
