import { explainError, type ErrPlatform } from "./explain";
import type { Platform, PostStats } from "../types";

/**
 * Giao diện chung của bộ đăng bài từng nền tảng: `run-due.ts` gọi giống nhau cho cả ba.
 * Mọi hàm nhận `fetch` để test bằng phản hồi giả. Không ghi token hay nội dung bài ra log.
 */
export type Fetch = typeof fetch;

export interface PostRow {
  id: string;
  workspace_id: string;
  video_id: string;
  platform: Platform;
  connection_id: string | null;
  title: string;
  caption: string;
  hashtags: string[];
  options: Record<string, unknown>;
  consent_at: string | null;
  scheduled_at: string | null;
  status: string;
  publish_ref: string | null;
  remote_id: string | null;
  remote_url: string | null;
  attempts: number;
  created_at?: string;
  published_at?: string | null;
  stats_at?: string | null;
}

export interface VideoRow {
  id: string;
  /** Video hay ảnh (thiếu cột = video, trước migration 0040). */
  kind?: "video" | "image";
  title: string;
  storage_path: string | null;
  size_bytes: number | null;
  mime: string | null;
  duration_sec: number | null;
  /** Khung hình (để biết video ngắn hay dài: Reels/Shorts hay video thường). Thiếu = chưa rõ. */
  width?: number | null;
  height?: number | null;
  /** Bản đã in phụ đề (nếu có); bài chọn `options.useSubtitled` thì đăng bản này. */
  subtitled_path?: string | null;
  subtitled_size?: number | null;
}

/** Nguồn file video: link tạm có chữ ký + đọc theo khoảng byte (để upload từng đoạn). */
export interface VideoSource {
  size: number;
  mime: string;
  signedUrl(): Promise<string>;
  /** Byte [start, endExclusive). */
  read(start: number, endExclusive: number): Promise<Uint8Array>;
  /**
   * Link công khai NẰM TRÊN TÊN MIỀN CỦA CERNO (proxy có chữ ký, hết hạn sau vài giờ) cho nền tảng chỉ nhận PULL_FROM_URL từ tên miền
   * đã xác minh (bài ảnh TikTok). Không có (chưa cấu hình địa chỉ https của site) thì null.
   */
  publicUrl?(): Promise<string | null>;
}

export type PublishResult =
  | { state: "published"; remoteId: string; url?: string | null; notice?: string | null; publishRef?: string | null }
  /** Đã tải lên và hẹn giờ ngay trên nền tảng (`scheduleAt`): nền tảng tự công khai đúng giờ; tới giờ Cerno chỉ hỏi trạng thái. */
  | { state: "scheduled"; remoteId: string; url?: string | null; notice?: string | null; publishRef: string }
  /** Đã gửi, nền tảng đang xử lý: lượt sau gọi `checkStatus`. */
  | { state: "processing"; publishRef: string; notice?: string | null }
  | {
      state: "failed";
      retryable: boolean;
      message: string;
      /** Token bị từ chối: thử làm mới token một lần rồi đăng lại. */
      auth?: boolean;
      /** Thời điểm nên thử lại (vd hạn mức YouTube đặt lại sang ngày mới). */
      retryAt?: number;
      /** Đã tạo được phiên trên nền tảng: ghi lại để không upload lại. */
      publishRef?: string | null;
      /** Nền tảng xác nhận phiên cũ đã bỏ (vd container Instagram hết hạn, chưa đăng): xoá `publish_ref` để lần thử lại tải lên từ đầu. */
      restart?: boolean;
    };

export interface PublishArgs {
  post: PostRow;
  video: VideoRow;
  accessToken: string;
  /** Tên tài khoản (vd username TikTok) để dựng link bài. */
  accountId?: string | null;
  file: VideoSource;
  /** Carousel: các ảnh còn lại theo thứ tự (sau `file`). Rỗng/không có = bài một ảnh. */
  extra?: VideoSource[];
  /** Ảnh bìa JPEG người dùng chọn (YouTube, Facebook). Không có = để nền tảng tự chọn. */
  cover?: (() => Promise<Uint8Array | null>) | null;
  env: Record<string, string | undefined>;
  /** Có giá trị (ms) = tải lên ngay nhưng nhờ nền tảng hẹn giờ công khai vào mốc này (chỉ YouTube, Facebook). */
  scheduleAt?: number | null;
  f?: Fetch;
}

/** Thao tác với video ĐÃ hẹn trên nền tảng (đổi giờ, xoá). `ref` = `publish_ref` của bài. Trả null nếu được, câu lỗi nếu không. */
export interface RemoteArgs {
  ref: string;
  accessToken: string;
  env: Record<string, string | undefined>;
  f?: Fetch;
}

/** Ghép ghi chú (bỏ rỗng). */
export const joinNotice = (...parts: (string | null | undefined)[]): string | null => parts.filter(Boolean).join(" ") || null;

export interface Publisher {
  platform: Platform;
  publish(args: PublishArgs): Promise<PublishResult>;
  checkStatus?(args: { post: PostRow; accessToken: string; accountId?: string | null; env: Record<string, string | undefined>; f?: Fetch }): Promise<PublishResult>;
  /** Đổi giờ công khai của video đã hẹn trên nền tảng. */
  reschedule?(args: RemoteArgs & { at: number; post: PostRow }): Promise<string | null>;
  /** Xoá video đã hẹn (chưa công khai) trên nền tảng. */
  remove?(args: RemoteArgs): Promise<string | null>;
  /** Số liệu nhiều bài một lượt; khoá = remote_id. */
  fetchStats?(args: { posts: PostRow[]; accessToken: string; env: Record<string, string | undefined>; f?: Fetch }): Promise<Map<string, PostStats>>;
}

/** Lỗi mạng (không gọi được) luôn là lỗi tạm. */
export const networkFail = (platform: string): PublishResult => ({ state: "failed", retryable: true, message: `Không kết nối được tới ${platform}, sẽ thử lại.` });

/** Đuôi gắn vào lỗi không đăng được: "Nguyên nhân: <câu tiếng Việt>" (nếu nhận ra) + "[Lỗi gốc: <mã, nội dung>]" để tra cứu. */
export function rawErr(platform: ErrPlatform, ...parts: (string | number | null | undefined)[]): string {
  const ok = parts.filter((x) => x !== undefined && x !== null && x !== "");
  const why = explainError(platform, ok.join(" "));
  const raw = ok.join(" · ").slice(0, 250);
  return `${why ? ` Nguyên nhân: ${why}.` : ""}${raw ? ` [Lỗi gốc: ${raw}]` : ""}`;
}

export async function readJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Số nguyên không âm hoặc undefined. */
export const count = (v: unknown): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
};
