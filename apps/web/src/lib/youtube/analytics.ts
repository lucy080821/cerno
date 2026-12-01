/**
 * YouTube Analytics API (số liệu RIÊNG của chủ kênh, cần OAuth): hàm thuần dựng truy vấn và đổi phản hồi thành bảng.
 * Tên cột tiếng Việt; một số cột trùng nhãn của mẫu "Kênh YouTube" nên mẫu tự khớp.
 * CHƯA thử với tài khoản thật: mọi tên metric/dimension dưới đây theo tài liệu YouTube Analytics API v2, và việc gom `insightTrafficSourceType`
 * vào các nhóm là suy đoán hợp lý, cần đối chiếu với báo cáo thật khi có kênh thử.
 */
import type { Row } from "@dashboard/chart-engine";
import type { InferredColumn } from "@/lib/google/sheet-data";
import { OAuthError } from "@/lib/oauth/types";

export class AnalyticsError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const YT_AN_PREFIX = "upload:ytan-";
export const ytAnDailyId = (channelId: string) => `${YT_AN_PREFIX}${channelId}-daily`;
export const ytAnVideosId = (channelId: string) => `${YT_AN_PREFIX}${channelId}-videos`;
export const isYoutubeAnalyticsSourceId = (id: string | null | undefined) => !!id && id.startsWith(YT_AN_PREFIX);

/** Số ngày lịch sử lấy cho bảng theo ngày; bảng theo video là tổng của khoảng này. */
export const DAILY_DAYS = 730;
export const VIDEO_DAYS = 90;
export const MAX_VIDEO_ROWS = 200;

/** Nhóm nguồn truy cập: khoá = `insightTrafficSourceType` của API. Loại không có trong bảng vào "Nguồn khác". */
const TRAFFIC_GROUPS: { column: string; types: string[] }[] = [
  { column: "Lượt xem từ Tìm kiếm YouTube", types: ["YT_SEARCH"] },
  { column: "Lượt xem từ Video đề xuất", types: ["RELATED_VIDEO"] },
  { column: "Lượt xem từ Duyệt và Trang chủ", types: ["SUBSCRIBER", "YT_OTHER_PAGE", "NOTIFICATION"] },
  { column: "Lượt xem từ Shorts", types: ["SHORTS"] },
  { column: "Lượt xem từ Bên ngoài YouTube", types: ["EXT_URL"] },
  { column: "Lượt xem từ Trang kênh", types: ["YT_CHANNEL"] },
  { column: "Lượt xem từ Danh sách phát", types: ["PLAYLIST"] },
];
const OTHER_TRAFFIC = "Lượt xem từ Nguồn khác";
export const TRAFFIC_COLUMNS = [...TRAFFIC_GROUPS.map((g) => g.column), OTHER_TRAFFIC];
const trafficColumnOf = (type: string): string => TRAFFIC_GROUPS.find((g) => g.types.includes(type))?.column ?? OTHER_TRAFFIC;

export const DAILY_AN_COLUMNS: InferredColumn[] = [
  { name: "Ngày", type: "date" },
  { name: "Lượt xem", type: "number" },
  { name: "Thời gian xem (phút)", type: "number" },
  { name: "Thời lượng xem trung bình (giây)", type: "number" },
  { name: "Tỷ lệ xem trung bình (%)", type: "number" },
  { name: "Người đăng ký mới", type: "number" },
  { name: "Người đăng ký mất", type: "number" },
  { name: "Người đăng ký ròng", type: "number" },
  { name: "Lượt thích", type: "number" },
  { name: "Bình luận", type: "number" },
  { name: "Lượt chia sẻ", type: "number" },
  ...TRAFFIC_COLUMNS.map((name) => ({ name, type: "number" as const })),
];

export const VIDEO_AN_COLUMNS: InferredColumn[] = [
  { name: "Tiêu đề video", type: "string" },
  { name: "Ngày đăng", type: "date" },
  { name: "Mã video", type: "string" },
  { name: "Lượt xem", type: "number" },
  { name: "Thời gian xem (phút)", type: "number" },
  { name: "Thời lượng xem trung bình (giây)", type: "number" },
  { name: "Tỷ lệ xem trung bình (%)", type: "number" },
  { name: "Người đăng ký mới", type: "number" },
  { name: "Lượt thích", type: "number" },
  { name: "Bình luận", type: "number" },
  { name: "Lượt chia sẻ", type: "number" },
];

export interface Report {
  headers: string[];
  rows: (string | number | null)[][];
}

type Fetch = typeof fetch;

/** Gọi `reports.query` cho kênh của người đã cấp quyền. Lỗi không bao giờ chứa token hay URL. */
export async function queryReport(
  token: string,
  p: { startDate: string; endDate: string; metrics: string[]; dimensions?: string[]; sort?: string; maxResults?: number },
  f: Fetch = fetch,
): Promise<Report> {
  const qs = new URLSearchParams({ ids: "channel==MINE", startDate: p.startDate, endDate: p.endDate, metrics: p.metrics.join(",") });
  if (p.dimensions?.length) qs.set("dimensions", p.dimensions.join(","));
  if (p.sort) qs.set("sort", p.sort);
  if (p.maxResults) qs.set("maxResults", String(p.maxResults));
  let res: Response;
  try {
    res = await f(`https://youtubeanalytics.googleapis.com/v2/reports?${qs}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
  } catch {
    throw new AnalyticsError("Không kết nối được tới YouTube Analytics, thử lại sau.", 502);
  }
  if (res.status === 401) throw new OAuthError("Quyền truy cập đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.", "revoked", 401);
  if (res.status === 403) throw new AnalyticsError("Tài khoản chưa cho phép đọc YouTube Analytics. Hãy kết nối lại và đồng ý mọi quyền.", 403);
  if (res.status === 429) throw new AnalyticsError("Hết hạn mức YouTube Analytics hôm nay, thử lại vào ngày mai.", 429);
  if (!res.ok) throw new AnalyticsError("YouTube Analytics đang lỗi, thử lại sau.", 502);
  const json = (await res.json().catch(() => null)) as { columnHeaders?: { name?: string }[]; rows?: (string | number | null)[][] } | null;
  return { headers: (json?.columnHeaders ?? []).map((h) => String(h.name ?? "")), rows: json?.rows ?? [] };
}

/** Tên metric → giá trị theo từng dòng của báo cáo. */
function field(report: Report, name: string): (row: (string | number | null)[]) => string | number | null {
  const i = report.headers.indexOf(name);
  return (row) => (i < 0 ? null : (row[i] ?? null));
}
const num = (v: string | number | null | undefined): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v: number | null, digits = 1): number | null => (v === null ? null : Math.round(v * 10 ** digits) / 10 ** digits);

/** Bảng theo ngày: báo cáo kênh theo ngày + báo cáo nguồn truy cập theo ngày (xoay thành cột). Ngày sắp tăng dần. */
export function buildDailyAnalytics(channel: Report, traffic: Report): Row[] {
  const day = field(channel, "day");
  const m = (n: string) => field(channel, n);
  const traffic_by_day = new Map<string, Record<string, number>>();
  const tDay = field(traffic, "day");
  const tType = field(traffic, "insightTrafficSourceType");
  const tViews = field(traffic, "views");
  for (const r of traffic.rows) {
    const d = String(tDay(r) ?? "");
    const v = num(tViews(r));
    if (!d || v === null) continue;
    const col = trafficColumnOf(String(tType(r) ?? ""));
    const acc = traffic_by_day.get(d) ?? {};
    acc[col] = (acc[col] ?? 0) + v;
    traffic_by_day.set(d, acc);
  }
  const rows: Row[] = [];
  for (const r of channel.rows) {
    const d = String(day(r) ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const gained = num(m("subscribersGained")(r));
    const lost = num(m("subscribersLost")(r));
    const t = traffic_by_day.get(d);
    const row: Row = {
      Ngày: d,
      "Lượt xem": num(m("views")(r)),
      "Thời gian xem (phút)": round(num(m("estimatedMinutesWatched")(r))),
      "Thời lượng xem trung bình (giây)": round(num(m("averageViewDuration")(r))),
      "Tỷ lệ xem trung bình (%)": round(num(m("averageViewPercentage")(r))),
      "Người đăng ký mới": gained,
      "Người đăng ký mất": lost,
      "Người đăng ký ròng": gained === null || lost === null ? null : gained - lost,
      "Lượt thích": num(m("likes")(r)),
      "Bình luận": num(m("comments")(r)),
      "Lượt chia sẻ": num(m("shares")(r)),
    };
    // Ngày không có báo cáo nguồn truy cập thì để trống (không phải 0), nhưng đã có báo cáo mà thiếu nhóm nào thì nhóm đó là 0.
    for (const c of TRAFFIC_COLUMNS) row[c] = t ? (t[c] ?? 0) : null;
    rows.push(row);
  }
  return rows.sort((a, b) => String(a["Ngày"]).localeCompare(String(b["Ngày"])));
}

export interface VideoMeta {
  title: string;
  publishedAt: string | null;
}

/** Bảng theo video: số liệu Analytics + tiêu đề/ngày đăng (lấy từ Data API). Video không tra được tiêu đề thì dùng mã video. */
export function buildVideoAnalytics(report: Report, meta: Map<string, VideoMeta>): Row[] {
  const vid = field(report, "video");
  const m = (n: string) => field(report, n);
  const rows: Row[] = [];
  for (const r of report.rows) {
    const id = String(vid(r) ?? "");
    if (!id) continue;
    const info = meta.get(id);
    rows.push({
      "Tiêu đề video": (info?.title ?? id).slice(0, 300),
      "Ngày đăng": info?.publishedAt ?? null,
      "Mã video": id,
      "Lượt xem": num(m("views")(r)),
      "Thời gian xem (phút)": round(num(m("estimatedMinutesWatched")(r))),
      "Thời lượng xem trung bình (giây)": round(num(m("averageViewDuration")(r))),
      "Tỷ lệ xem trung bình (%)": round(num(m("averageViewPercentage")(r))),
      "Người đăng ký mới": num(m("subscribersGained")(r)),
      "Lượt thích": num(m("likes")(r)),
      "Bình luận": num(m("comments")(r)),
      "Lượt chia sẻ": num(m("shares")(r)),
    });
  }
  return rows;
}

export const DAILY_METRICS = ["views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained", "subscribersLost", "likes", "comments", "shares"];
export const VIDEO_METRICS = ["views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained", "likes", "comments", "shares"];

/** Lấy tiêu đề + ngày đăng của các video bằng Data API với token của chủ kênh (50 video/lần). Lỗi → bỏ qua, dùng mã video làm tên. */
export async function fetchVideoMeta(token: string, ids: string[], f: Fetch = fetch): Promise<Map<string, VideoMeta>> {
  const out = new Map<string, VideoMeta>();
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const res = await f(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids.slice(i, i + 50).map(encodeURIComponent).join(",")}&maxResults=50`, {
        headers: { authorization: `Bearer ${token}`, accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
      if (!res.ok) continue;
      const json = (await res.json().catch(() => null)) as { items?: { id?: string; snippet?: { title?: string; publishedAt?: string } }[] } | null;
      for (const v of json?.items ?? []) {
        if (typeof v.id !== "string") continue;
        const pub = v.snippet?.publishedAt;
        out.set(v.id, { title: String(v.snippet?.title ?? v.id), publishedAt: pub && /^\d{4}-\d{2}-\d{2}/.test(pub) ? pub.slice(0, 10) : null });
      }
    } catch {
      /* làm hết sức */
    }
  }
  return out;
}

/** Ngày yyyy-mm-dd lùi `days` ngày so với `from` (UTC). */
export const isoDaysBefore = (from: Date, days: number): string => new Date(from.getTime() - days * 86_400_000).toISOString().slice(0, 10);
