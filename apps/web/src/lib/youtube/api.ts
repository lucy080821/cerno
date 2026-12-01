/**
 * Lấy số liệu CÔNG KHAI của một kênh YouTube bằng YouTube Data API v3 + khóa API (không cần người dùng đăng nhập hay duyệt app).
 * Chỉ đọc thông tin ai cũng xem được: tiêu đề, ngày đăng, lượt xem, lượt thích, bình luận, thời lượng của các video đã đăng.
 * Số liệu riêng của chủ kênh (YouTube Analytics: người đăng ký mới, thời gian xem...) cần OAuth nên KHÔNG có ở đây.
 */
import type { Row } from "@dashboard/chart-engine";
import type { InferredColumn } from "@/lib/google/sheet-data";

export class YouTubeError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type ChannelRef = { by: "id" | "handle"; value: string };

/** Tên cột đúng bằng nhãn các vai của mẫu "Kênh YouTube" (content/templates/youtube-kenh.ts) nên mẫu tự khớp, không phải ghép tay. */
export const YT_COLUMNS: InferredColumn[] = [
  { name: "Tiêu đề video", type: "string" },
  { name: "Ngày đăng", type: "date" },
  { name: "Lượt xem", type: "number" },
  { name: "Lượt thích", type: "number" },
  { name: "Bình luận", type: "number" },
  { name: "Thời lượng (giây)", type: "number" },
  { name: "Mã video", type: "string" },
];

export const YT_SPREADSHEET_PREFIX = "upload:youtube-";
export const ytSpreadsheetId = (channelId: string) => `${YT_SPREADSHEET_PREFIX}${channelId}`;
export const isYoutubeSourceId = (id: string | null | undefined) => !!id && id.startsWith(YT_SPREADSHEET_PREFIX);
export const channelIdFromSpreadsheetId = (id: string) => id.slice(YT_SPREADSHEET_PREFIX.length);
/** Nguồn "theo ngày" dựng từ các ảnh chụp hằng ngày (tiền tố KHÁC `upload:youtube-` để không lẫn với nguồn danh sách video). */
export const YT_DAILY_PREFIX = "upload:ytdaily-";
export const ytDailySpreadsheetId = (channelId: string) => `${YT_DAILY_PREFIX}${channelId}`;
export const isYoutubeDailySourceId = (id: string | null | undefined) => !!id && id.startsWith(YT_DAILY_PREFIX);

/** Số video tối đa mỗi lần lấy (mỗi 50 video tốn 2 đơn vị hạn mức trong 10.000 đơn vị/ngày của khóa). */
export const MAX_VIDEOS = 500;

const CHANNEL_ID = /^UC[\w-]{22}$/;
const HANDLE = /^@?[\w.\-·]{3,60}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

/** Nhận link kênh (youtube.com/@tên, /channel/UC...), @tên hoặc mã kênh UC...; không nhận link video và tên tuỳ chỉnh /c/ (API không tra được). */
export function parseChannelInput(raw: string): ChannelRef {
  const text = raw.trim();
  if (!text) throw new YouTubeError("Hãy dán link kênh YouTube.", 400);
  if (CHANNEL_ID.test(text)) return { by: "id", value: text };
  if (/^@/.test(text) && HANDLE.test(text)) return { by: "handle", value: text };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new YouTubeError("Link kênh không hợp lệ. Ví dụ: youtube.com/@tenkenh", 400);
  }
  if (!HOSTS.has(url.hostname.toLowerCase())) throw new YouTubeError("Chỉ nhận link của youtube.com.", 400);
  const parts = url.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  const first = parts[0] ?? "";
  if (first.startsWith("@") && HANDLE.test(first)) return { by: "handle", value: first };
  if (first === "channel" && CHANNEL_ID.test(parts[1] ?? "")) return { by: "id", value: parts[1]! };
  if (first === "watch" || first === "shorts" || first === "playlist" || url.hostname === "youtu.be") {
    throw new YouTubeError("Đây là link video hoặc danh sách phát. Hãy dán link KÊNH (youtube.com/@tenkenh).", 400);
  }
  throw new YouTubeError("Không nhận ra link kênh. Hãy dùng dạng youtube.com/@tenkenh hoặc youtube.com/channel/UC...", 400);
}

/** "PT1H2M3S" → 3723 giây. Video đang phát trực tiếp/chưa có thời lượng ("P0D") → 0. */
export function parseIsoDuration(iso: string | undefined): number | null {
  if (!iso) return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return null;
  const [d, h, mi, s] = [m[1], m[2], m[3], m[4]].map((x) => Number(x ?? 0));
  return d! * 86_400 + h! * 3600 + mi! * 60 + s!;
}

type Fetch = typeof fetch;
const BASE = "https://www.googleapis.com/youtube/v3";

async function call(key: string, path: string, params: Record<string, string>, f: Fetch): Promise<any> {
  const qs = new URLSearchParams({ ...params, key });
  let res: Response;
  try {
    res = await f(`${BASE}/${path}?${qs}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch {
    throw new YouTubeError("Không kết nối được tới YouTube, thử lại sau.", 502);
  }
  if (res.ok) return res.json();
  const body = (await res.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null;
  const reason = body?.error?.errors?.[0]?.reason ?? "";
  // Không bao giờ đưa URL (có khóa API) vào thông báo lỗi.
  if (reason === "quotaExceeded" || reason === "rateLimitExceeded") throw new YouTubeError("Hôm nay đã hết hạn mức lấy dữ liệu YouTube, thử lại vào ngày mai.", 429);
  if (res.status === 400 || res.status === 403) throw new YouTubeError("Khóa YouTube API chưa hợp lệ hoặc chưa được bật quyền. Liên hệ quản trị.", 503);
  throw new YouTubeError("YouTube đang lỗi, thử lại sau.", 502);
}

/** Số liệu cấp kênh tại thời điểm lấy (công khai). `subscribers` null khi chủ kênh ẩn số người đăng ký. */
export interface ChannelStats {
  subscribers: number | null;
  totalViews: number | null;
  videoCount: number | null;
}

export interface ChannelData {
  channelId: string;
  title: string;
  rows: Row[];
  truncated: boolean;
  stats: ChannelStats;
}

const day = (iso: string | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null);
const count = (v: string | undefined): number | null => (v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export async function fetchChannel(key: string, ref: ChannelRef, f: Fetch = fetch): Promise<ChannelData> {
  const q: Record<string, string> = ref.by === "id" ? { id: ref.value } : { forHandle: ref.value };
  const ch = await call(key, "channels", { part: "snippet,contentDetails,statistics", ...q }, f);
  const item = ch.items?.[0];
  if (!item) throw new YouTubeError("Không tìm thấy kênh này. Kiểm tra lại link.", 404);
  const uploads: string | undefined = item.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new YouTubeError("Kênh này chưa có video công khai.", 404);

  const ids: string[] = [];
  let page: string | undefined;
  let truncated = false;
  do {
    const list = await call(key, "playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "50", ...(page ? { pageToken: page } : {}) }, f);
    for (const it of list.items ?? []) {
      const id = it.contentDetails?.videoId;
      if (typeof id === "string") ids.push(id);
    }
    page = list.nextPageToken;
    if (ids.length >= MAX_VIDEOS) {
      truncated = !!page || ids.length > MAX_VIDEOS;
      ids.length = Math.min(ids.length, MAX_VIDEOS);
      break;
    }
  } while (page);

  const rows: Row[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const vids = await call(key, "videos", { part: "snippet,statistics,contentDetails", id: ids.slice(i, i + 50).join(","), maxResults: "50" }, f);
    for (const v of vids.items ?? []) {
      rows.push({
        "Tiêu đề video": String(v.snippet?.title ?? "").slice(0, 300),
        "Ngày đăng": day(v.snippet?.publishedAt),
        "Lượt xem": count(v.statistics?.viewCount),
        // Chủ kênh có thể ẩn lượt thích hoặc tắt bình luận: trường vắng mặt thì để trống, không coi là 0.
        "Lượt thích": count(v.statistics?.likeCount),
        "Bình luận": count(v.statistics?.commentCount),
        "Thời lượng (giây)": parseIsoDuration(v.contentDetails?.duration),
        "Mã video": String(v.id ?? ""),
      });
    }
  }
  const st = item.statistics ?? {};
  const stats: ChannelStats = { subscribers: st.hiddenSubscriberCount ? null : count(st.subscriberCount), totalViews: count(st.viewCount), videoCount: count(st.videoCount) };
  return { channelId: String(item.id), title: String(item.snippet?.title ?? "Kênh YouTube").slice(0, 120), rows, truncated, stats };
}
