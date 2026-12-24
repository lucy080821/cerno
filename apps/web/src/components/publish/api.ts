"use client";

import type { LibraryPrefs } from "@/lib/publish/library-prefs";
import type { BrandProfile, MediaSettings } from "@/lib/publish/media-settings";
import type { AccountItem, AnalysisStatus, ChannelItem, Platform, PostDraft, PostItem, VideoItem } from "@/lib/publish/types";
import type { CreatorInfo } from "@/lib/publish/publishers/tiktok";
import type { SubLang, SubtitleDoc } from "@/lib/publish/subtitles";
import type { Chapter } from "@/lib/publish/chapters";
import type { Idea } from "@/lib/publish/ideas";
import type { StudioKey } from "@/lib/publish/yt-extras";
import type { ReviewInfo } from "@/lib/publish/review";
import type { HeardSpeech, TSegment, TWord } from "@/lib/publish/transcript";
import type { SearchHit } from "@/lib/publish/search";

/** Gọi API /api/publish/* từ trình duyệt. Lỗi ném `ApiError` mang câu báo lỗi của máy chủ. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: Record<string, unknown> = {}) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init, headers: typeof init?.body === "string" ? { "content-type": "application/json", ...init.headers } : init?.headers });
  } catch {
    throw new ApiError("Lỗi mạng, thử lại sau.", 0);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(typeof json.error === "string" ? json.error : "Có lỗi xảy ra, thử lại sau.", res.status, json);
  return json as T;
}

export interface AiPrefs {
  autoAnalyze: boolean;
  language: "auto" | "vi" | "en";
}
export interface DraftCaptions {
  hooks?: string[];
  youtube?: { title: string; description: string; tags: string[] };
  tiktok?: { caption: string };
  facebook?: { caption: string };
  instagram?: { caption: string };
  linkedin?: { caption: string };
}
export interface VideoAnalysis {
  status: AnalysisStatus;
  error: string | null;
  language: string | null;
  transcript: string | null;
  /** Mô tả hình ảnh do AI xem khung hình soạn ra. */
  visual?: string | null;
  draft: DraftCaptions | null;
  /** Các câu của lời thoại có mốc thời gian: nền dựng phụ đề. */
  segments?: TSegment[];
  words?: TWord[];
}
export interface VideoDetail {
  url: string | null;
  analysis?: VideoAnalysis;
  subtitles?: SubtitleDoc | null;
  subtitled?: { size: number; at: string | null; url: string | null } | null;
}
export interface AnalyzeResult {
  status: "done" | "no_speech";
  language?: string;
  draft?: DraftCaptions | null;
  draftError?: string | null;
  /** AI đã xem được hình / nghe được lời thoại trong lần phân tích này. */
  seen?: boolean;
  heard?: boolean;
}

const callForm = <T,>(url: string, form: FormData): Promise<T> => call<T>(url, { method: "POST", body: form });
const body = (v: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(v) });

export interface YoutubeInfo {
  playlists: { id: string; title: string }[];
  playlistError: string | null;
  needsReconnect: boolean;
  canAddToPlaylist: boolean;
  categories: { id: string; title: string }[] | null;
}

export interface UsageInfo {
  plan: "free" | "paid";
  planLabel: string;
  channels: { used: number; max: number };
  storage: { used: number; max: number };
}

export const api = {
  usage: () => call<UsageInfo>("/api/publish/usage"),
  videos: () => call<{ videos: VideoItem[] }>("/api/publish/videos"),
  searchMedia: (q: string) => call<{ hits: Record<string, SearchHit[]> }>(`/api/publish/videos/search?q=${encodeURIComponent(q)}`),
  videoUrl: (id: string) => call<VideoDetail>(`/api/publish/videos/${id}`),
  saveSubtitles: (id: string, doc: SubtitleDoc) => call<{ ok: true }>(`/api/publish/videos/${id}/subtitles`, body(doc, "PUT")),
  subtitledUpload: (id: string) => call<{ upload: string }>(`/api/publish/videos/${id}/subtitled`, body({})),
  subtitledDone: (id: string) => call<{ ok: true; size: number }>(`/api/publish/videos/${id}/subtitled`, body({}, "PUT")),
  deleteSubtitled: (id: string) => call<{ ok: true }>(`/api/publish/videos/${id}/subtitled`, { method: "DELETE" }),
  libraryPrefs: () => call<{ prefs: LibraryPrefs; migrationNeeded?: boolean }>("/api/publish/library-prefs"),
  settings: () => call<{ settings: MediaSettings; channels: ChannelItem[]; migrationNeeded?: boolean }>("/api/publish/settings"),
  saveSettings: (v: { times: MediaSettings["times"] } | { mail: MediaSettings["mail"] } | { brand: BrandProfile; channelId?: string }) => call<{ settings: MediaSettings }>("/api/publish/settings", body(v, "PUT")),
  saveLibraryPrefs: (v: LibraryPrefs) => call<{ ok: true }>("/api/publish/library-prefs", body(v, "PUT")),
  aiPrefs: () => call<{ prefs: AiPrefs; migrationNeeded?: boolean }>("/api/publish/ai-prefs"),
  saveAiPrefs: (v: AiPrefs) => call<{ ok: true }>("/api/publish/ai-prefs", body(v, "PUT")),
  /** Gửi âm thanh + khung hình đã tách để nhận dạng, xem hình và soạn caption. */
  analyzeVideo: async (id: string, audio: Blob | HeardSpeech | null, language: AiPrefs["language"], frames: Blob[] = []): Promise<AnalyzeResult> => {
    const form = new FormData();
    if (audio instanceof Blob) form.append("audio", audio, "audio.wav");
    else if (audio) form.append("transcript", JSON.stringify(audio));
    frames.forEach((f, i) => form.append("frame", f, `frame-${i}.jpg`));
    form.append("language", language);
    return callForm<AnalyzeResult>(`/api/publish/videos/${id}/analyze`, form);
  },
  /** Nghe một khúc MP3 (tối đa 10 phút) của video dài; `start` = giây bắt đầu của khúc trong video. */
  transcribePart: (id: string, start: number, mp3: Blob, language: AiPrefs["language"]) => {
    const form = new FormData();
    form.append("audio", mp3, "audio.mp3");
    form.append("start", String(start));
    form.append("language", language);
    return callForm<HeardSpeech>(`/api/publish/videos/${id}/transcribe`, form);
  },
  updateVideo: (id: string, v: { title?: string; note?: string; tags?: string[] }) => call(`/api/publish/videos/${id}`, body(v, "PATCH")),
  deleteVideo: (id: string) => call(`/api/publish/videos/${id}`, { method: "DELETE" }),
  posts: (q: { from?: string; to?: string; video?: string } = {}) => {
    const s = new URLSearchParams(Object.entries(q).filter(([, v]) => !!v) as [string, string][]);
    return call<{ posts: PostItem[] }>(`/api/publish/posts${s.size ? `?${s}` : ""}`);
  },
  savePosts: (v: { videoId: string; posts: PostDraft[]; now: boolean }) => call<{ ids: string[]; posts: PostItem[] }>("/api/publish/posts", body(v)),
  review: (videoId: string) => call<{ review: ReviewInfo | null }>(`/api/publish/reviews?video=${videoId}`),
  sendReview: (v: { videoId: string; posts: PostDraft[] }) => call<{ review: ReviewInfo | null }>("/api/publish/reviews", body(v)),
  revokeReview: (id: string) => call(`/api/publish/reviews?id=${id}`, { method: "DELETE" }),
  studioTick: (postId: string, key: StudioKey, done: boolean) => call<{ ok: true }>(`/api/publish/posts/${postId}/studio`, body({ key, done }, "PUT")),
  suggestCards: (videoId: string) => call<{ cards: { atSec: number; label: string }[] }>(`/api/publish/videos/${videoId}/cards`, { method: "POST" }),
  chapters: (videoId: string) => call<{ chapters: Chapter[]; heardTo: number }>(`/api/publish/videos/${videoId}/chapters`, { method: "POST" }),
  translate: (videoId: string, to: SubLang, lines: string[]) => call<{ lines: string[] }>(`/api/publish/videos/${videoId}/translate`, body({ to, lines })),
  ideas: (topic: string, lang: "vi" | "en") => call<{ ideas: Idea[] }>("/api/publish/ideas", body({ topic, lang })),
  script: (idea: Idea, lang: "vi" | "en") => call<{ script: string }>("/api/publish/ideas", body({ idea, lang })),
  reschedule: (id: string, scheduledAt: string) => call(`/api/publish/posts/${id}`, body({ scheduledAt }, "PATCH")),
  cancel: (id: string) => call<{ ok: boolean; warning?: string | null }>(`/api/publish/posts/${id}/cancel`, { method: "POST" }),
  refreshStats: () => call<{ updated: number }>("/api/publish/posts/stats", { method: "POST" }),
  retry: (id: string) => call(`/api/publish/posts/${id}/retry`, { method: "POST" }),
  accounts: () => call<{ accounts: AccountItem[]; configured: Record<Platform, boolean>; channels: ChannelItem[] | null }>("/api/publish/accounts"),
  createChannel: (name: string) => call<{ channel: ChannelItem }>("/api/publish/channels", body({ name })),
  renameChannel: (id: string, name: string) => call<{ channel: ChannelItem }>(`/api/publish/channels?id=${encodeURIComponent(id)}`, body({ name }, "PATCH")),
  deleteChannel: (id: string) => call<{ ok: true }>(`/api/publish/channels?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  youtubeInfo: (connectionId: string) =>
    call<YoutubeInfo>(`/api/publish/accounts?youtube=${encodeURIComponent(connectionId)}`),
  creator: (connectionId: string) => call<{ creator: CreatorInfo }>(`/api/publish/accounts?creator=${encodeURIComponent(connectionId)}`),
  disconnect: (id: string) => call(`/api/publish/accounts?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  pending: (id: string) => call<{ provider: string; accounts: { id: string; name: string }[] }>(`/api/publish/accounts/pending?id=${encodeURIComponent(id)}`),
  pickPending: (id: string, accountIds: string[]) => call<{ saved: number }>("/api/publish/accounts/pending", body({ id, accountIds })),
  repurposeSuggest: (id: string) => call<{ clips: { start: number; end: number; title: string; reason: string }[]; segments: TSegment[]; words: TWord[]; trialLeft: number | null }>(`/api/publish/videos/${id}/repurpose`, body({})),
  caption: (v: { videoId: string; platforms: Platform[]; note?: string; tone?: string; lang: "vi" | "en"; connections?: Partial<Record<Platform, string>> }) =>
    call<{ captions: DraftCaptions }>(
      "/api/publish/caption",
      body(v),
    ),
  aiKeys: () => call<{ keys: { provider: string; base_url: string | null; model: string; key_hint: string | null; updated_at: string }[]; defaults: Record<string, string>; sharedStt?: boolean; cernoAi?: boolean }>("/api/publish/ai-key"),
  saveAiKey: (v: { provider: string; model: string; baseUrl?: string; apiKey?: string; testOnly?: boolean }) => call<{ ok: true }>("/api/publish/ai-key", body(v, "PUT")),
  coverUpload: (videoId: string, size: number) => call<{ path: string; upload: string }>("/api/publish/covers", body({ videoId, size })),
  coverUrl: (path: string) => call<{ url: string | null }>(`/api/publish/covers?path=${encodeURIComponent(path)}`),
  imageReplace: (id: string, size: number) => call<{ path: string; upload: string; thumbUpload: string | null }>(`/api/publish/videos/${id}/image`, body({ size })),
  imageReplaceDone: (id: string, v: { path: string; width: number; height: number; thumbnail: boolean }) => call<{ ok: true }>(`/api/publish/videos/${id}/image`, body(v, "PUT")),
  deleteAiKey: (provider: string) => call(`/api/publish/ai-key?provider=${encodeURIComponent(provider)}`, { method: "DELETE" }),
};

/** Đọc thời lượng, khung hình và chụp ảnh thu nhỏ (JPEG) của video ngay trong trình duyệt. Lỗi thì trả giá trị rỗng. */
export function probeVideo(file: File): Promise<{ duration: number | null; width: number | null; height: number | null; thumb: Blob | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.playsInline = true;
    let done = false;
    const finish = (thumb: Blob | null) => {
      if (done) return;
      done = true;
      const r = { duration: Number.isFinite(v.duration) ? v.duration : null, width: v.videoWidth || null, height: v.videoHeight || null, thumb };
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => finish(null), 8000);
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(1, (v.duration || 2) / 2);
    };
    v.onseeked = () => {
      clearTimeout(timer);
      try {
        const scale = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight, 1));
        const c = document.createElement("canvas");
        c.width = Math.round(v.videoWidth * scale);
        c.height = Math.round(v.videoHeight * scale);
        c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => finish(b), "image/jpeg", 0.8);
      } catch {
        finish(null);
      }
    };
    v.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    v.src = url;
  });
}

/** Tải file lên link có chữ ký của Supabase Storage bằng XHR để có tiến độ. */
export function putSigned(url: string, file: Blob, onProgress?: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "true");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError("Tải lên thất bại.", xhr.status)));
    xhr.onerror = () => reject(new ApiError("Lỗi mạng khi tải video lên.", 0));
    xhr.send(file);
  });
}

/**
 * Tải một ảnh (đã là JPEG vừa khung 1080p, xem `prepareImage`) vào thư viện ảnh: xin link → gửi ảnh + ảnh thu nhỏ → báo hoàn tất.
 */
export async function uploadImage(img: { jpeg: Blob; thumb: Blob | null; width: number; height: number }, name: string, onProgress?: (pct: number) => void): Promise<string> {
  const r = await call<{ videoId: string; upload: string; thumbUpload: string | null }>(
    "/api/publish/videos/upload-url",
    body({ filename: name, size: img.jpeg.size, mime: "image/jpeg", kind: "image" }),
  );
  await putSigned(r.upload, img.jpeg, onProgress);
  const thumb = await putThumb(r.thumbUpload, img.thumb);
  await call(`/api/publish/videos/${r.videoId}/complete`, body({ duration: null, width: img.width, height: img.height, thumbnail: thumb }));
  return r.videoId;
}

/** Lưu đè ảnh đã sửa (file mới, ảnh cũ bị xoá sau khi máy chủ kiểm xong). */
export async function replaceImage(id: string, img: { jpeg: Blob; thumb: Blob | null; width: number; height: number }): Promise<void> {
  const r = await api.imageReplace(id, img.jpeg.size);
  await putSigned(r.upload, img.jpeg);
  const thumb = await putThumb(r.thumbUpload, img.thumb);
  await api.imageReplaceDone(id, { path: r.path, width: img.width, height: img.height, thumbnail: thumb });
}

async function putThumb(url: string | null, thumb: Blob | null): Promise<boolean> {
  if (!url || !thumb) return false;
  try {
    await putSigned(url, new File([thumb], "thumb.jpg", { type: "image/jpeg" }));
    return true;
  } catch {
    return false;
  }
}

/** Tải một video: xin link → gửi file (+ ảnh thu nhỏ) → báo máy chủ hoàn tất. */
export async function uploadVideo(file: File, onProgress: (pct: number) => void): Promise<string> {
  const meta = await probeVideo(file);
  const mime = file.type || "video/mp4";
  const r = await call<{ videoId: string; upload: string; uploads?: string[]; partBytes?: number; thumbUpload: string | null }>(
    "/api/publish/videos/upload-url",
    body({ filename: file.name, size: file.size, mime }),
  );
  const uploads = r.uploads?.length ? r.uploads : [r.upload];
  if (uploads.length === 1) {
    await putSigned(uploads[0] as string, file, onProgress);
  } else {
    // Video lớn: gửi lần lượt từng phần (Supabase gói Free chặn 50 MB/file), mỗi phần thử lại một lần khi lỗi mạng.
    const step = r.partBytes ?? Math.ceil(file.size / uploads.length);
    for (let i = 0; i < uploads.length; i++) {
      const start = i * step;
      const part = file.slice(start, Math.min(file.size, start + step), mime);
      const report = (pct: number) => onProgress(Math.round(((start + (part.size * pct) / 100) / file.size) * 100));
      try {
        await putSigned(uploads[i] as string, part, report);
      } catch {
        await putSigned(uploads[i] as string, part, report);
      }
    }
  }
  let thumb = false;
  if (meta.thumb && r.thumbUpload) {
    try {
      await putSigned(r.thumbUpload, new File([meta.thumb], "thumb.jpg", { type: "image/jpeg" }));
      thumb = true;
    } catch {
      /* thiếu ảnh thu nhỏ không sao */
    }
  }
  await call(`/api/publish/videos/${r.videoId}/complete`, body({ duration: meta.duration, width: meta.width, height: meta.height, thumbnail: thumb }));
  return r.videoId;
}

/**
 * Vẽ ảnh/khung hình ra JPEG: cạnh dài ≤ 1920px, giảm chất lượng dần cho tới ≤ 2 MB (giới hạn ảnh bìa của YouTube).
 * Ném lỗi nếu canvas bị "bẩn" (ảnh khác nguồn không cho đọc) hoặc vẫn quá lớn.
 */
export async function toJpeg(src: CanvasImageSource, w: number, h: number, maxBytes: number): Promise<Blob> {
  const scale = Math.min(1, 1920 / Math.max(w, h, 1));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d");
  if (!ctx) throw new ApiError("Trình duyệt không xử lý được ảnh.", 0);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  for (const q of [0.9, 0.8, 0.7, 0.6, 0.5]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (!b) throw new ApiError("Trình duyệt không xử lý được ảnh.", 0);
    if (b.size <= maxBytes) return b;
  }
  throw new ApiError("Ảnh quá lớn, hãy chọn ảnh khác.", 0);
}

/** Đọc file ảnh người dùng chọn thành JPEG. */
export async function imageFileToJpeg(file: File, maxBytes: number): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new ApiError("Không đọc được ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP.", 0));
      img.src = url;
    });
    return await toJpeg(img, img.naturalWidth, img.naturalHeight, maxBytes);
  } finally {
    URL.revokeObjectURL(url);
  }
}
