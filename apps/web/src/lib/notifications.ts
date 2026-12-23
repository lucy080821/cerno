import { z } from "zod";
import { normalizeEmail } from "@/lib/embed/email";
import { CHANNEL_PROVIDERS } from "@/lib/plan";
import { PLATFORM_NAME, providerPlatform, vnDay, type Platform } from "@/lib/publish/types";

/**
 * Chuông thông báo: tin admin gửi (bảng `announcements`) và sự kiện của chính người dùng. Sự kiện KHÔNG lưu bảng riêng mà tính từ dữ liệu
 * hiện tại, nên xử lý xong là tự mất. Phần thuần, dùng cả hai phía.
 */
export const ANNOUNCEMENT_KINDS = ["news", "info", "incident", "offer"] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];
export const KIND_LABEL: Record<AnnouncementKind, string> = { news: "Tính năng mới", info: "Thông tin", incident: "Sự cố, bảo trì", offer: "Ưu đãi" };

export const AUDIENCES = ["all", "free", "paid", "provider", "users"] as const;
export type Audience = (typeof AUDIENCES)[number];
export const AUDIENCE_LABEL: Record<Audience, string> = {
  all: "Tất cả người dùng",
  free: "Gói Miễn phí",
  paid: "Gói Trả phí",
  provider: "Đã kết nối nền tảng",
  users: "Người cụ thể",
};

export const MAX_TITLE = 120;
export const MAX_BODY = 1000;
export const MAX_TARGET_USERS = 50;
/** Admin để trống ngày hết hạn thì tin hiện bấy nhiêu ngày. */
export const DEFAULT_DAYS = 90;
const DAY = 86_400_000;

/** Trang trong Cerno ("/publish") hoặc địa chỉ https; chặn "//host", "/\host" và mọi giao thức khác. */
export function isSafeLink(v: string): boolean {
  if (/^\/(?![/\\])[^\s\\]*$/.test(v)) return true;
  return /^https:\/\/[^\s\\]+$/i.test(v) && URL.canParse(v);
}

const optional = (max: number, message: string) => z.string().trim().max(max, message).nullish().transform((v) => v || null);
const time = z.string().datetime({ message: "Thời gian không hợp lệ." }).nullish();

/** Dữ liệu admin gửi lên → cột của bảng (trừ `target_users`, máy chủ tra từ `emails`). */
export const AnnouncementInput = z
  .object({
    kind: z.enum(ANNOUNCEMENT_KINDS),
    title: z.string().trim().min(1, "Nhập tiêu đề.").max(MAX_TITLE, "Tiêu đề quá dài."),
    body: z.string().trim().min(1, "Nhập nội dung.").max(MAX_BODY, "Nội dung quá dài."),
    title_en: optional(MAX_TITLE, "Tiêu đề quá dài."),
    body_en: optional(MAX_BODY, "Nội dung quá dài."),
    link: optional(500, "Link quá dài."),
    audience: z.enum(AUDIENCES),
    target_provider: z.string().nullish(),
    emails: z.string().max(10_000).default(""),
    publish_at: time,
    expires_at: time,
  })
  .transform((d, ctx) => {
    const fail = (message: string) => {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      return z.NEVER;
    };
    if (!d.title_en !== !d.body_en) return fail("Bản tiếng Anh cần đủ cả tiêu đề và nội dung.");
    if (d.link && !isSafeLink(d.link)) return fail("Link phải bắt đầu bằng https:// hoặc là trang trong Cerno, ví dụ /publish.");
    if (d.audience === "provider" && !CHANNEL_PROVIDERS.includes(d.target_provider ?? "")) return fail("Chọn nền tảng.");
    const emails = new Set<string>();
    if (d.audience === "users") {
      for (const p of d.emails.split(/[\s,;]+/).filter(Boolean)) {
        const e = normalizeEmail(p);
        if (!e) return fail(`Email không hợp lệ: ${p.slice(0, 80)}`);
        emails.add(e);
      }
      if (!emails.size) return fail("Nhập ít nhất một email.");
      if (emails.size > MAX_TARGET_USERS) return fail(`Tối đa ${MAX_TARGET_USERS} email mỗi tin.`);
    }
    const publish = d.publish_at ? Date.parse(d.publish_at) : Date.now();
    const expires = d.expires_at ? Date.parse(d.expires_at) : publish + DEFAULT_DAYS * DAY;
    if (expires <= publish || expires <= Date.now()) return fail("Ngày hết hạn phải sau giờ gửi và sau hiện tại.");
    return {
      row: {
        kind: d.kind,
        title: d.title,
        body: d.body,
        title_en: d.title_en,
        body_en: d.body_en,
        link: d.link,
        audience: d.audience,
        target_provider: d.audience === "provider" ? d.target_provider! : null,
        publish_at: new Date(publish).toISOString(),
        expires_at: new Date(expires).toISOString(),
      },
      emails: [...emails],
    };
  });

/** Một dòng của RPC `admin_announcements`. */
export interface AnnouncementRow {
  id: string;
  kind: AnnouncementKind;
  title: string;
  body: string;
  title_en: string | null;
  body_en: string | null;
  link: string | null;
  audience: Audience;
  target_provider: string | null;
  target_emails: string[];
  publish_at: string;
  expires_at: string;
  revoked_at: string | null;
  recipients: number;
  reads: number;
  clicks: number;
}

export type AnnouncementState = "revoked" | "expired" | "scheduled" | "live";
export const STATE_LABEL: Record<AnnouncementState, string> = { revoked: "Đã thu hồi", expired: "Hết hạn", scheduled: "Đã hẹn", live: "Đang hiện" };
export function announcementState(a: Pick<AnnouncementRow, "publish_at" | "expires_at" | "revoked_at">, now = Date.now()): AnnouncementState {
  if (a.revoked_at) return "revoked";
  if (Date.parse(a.expires_at) <= now) return "expired";
  return Date.parse(a.publish_at) > now ? "scheduled" : "live";
}

/** Một mục trong chuông. */
export interface NotificationItem {
  key: string;
  kind: AnnouncementKind | "alert";
  title: string;
  body: string;
  /** Bản tiếng Anh của tin admin; sự kiện tự động thì dịch bằng từ điển. */
  title_en?: string | null;
  body_en?: string | null;
  /** Tên do người dùng đặt (bài, tài khoản): không dịch. */
  subject?: string | null;
  link: string | null;
  /** null = việc đang diễn ra, không gắn với một thời điểm (luôn đứng đầu). */
  at: string | null;
  read: boolean;
}

export interface NoticeData {
  failed: { id: string; platform: Platform; title: string | null; last_error: string | null; updated_at: string; social_videos: { title: string | null } | null }[];
  connections: { id: string; provider: string; account_name: string | null; status: string; access_expires_at: string | null; updated_at: string }[];
  /** Phần trăm dung lượng đã dùng; null = không đếm được. */
  storagePercent: number | null;
  /** Ngày hết hạn của gói Trả phí, chỉ khi đã tới lúc nhắc. */
  planUntil: string | null;
}

const vnDate = (iso: string) => vnDay(iso).split("-").reverse().join("/");

/** Sự kiện cần người dùng xử lý. Khoá đổi khi sự việc lặp lại (lỗi lần nữa, hạn mới, tháng mới) nên được báo lại là chưa đọc. */
export function autoNotices(d: NoticeData, now = new Date()): Omit<NotificationItem, "read">[] {
  const out: Omit<NotificationItem, "read">[] = [];
  if (d.planUntil) out.push({ key: `plan:${d.planUntil}`, kind: "alert", title: `Gói Trả phí hết hạn ngày ${vnDate(d.planUntil)}`, body: "Gia hạn để giữ hạn mức hiện tại.", link: "/upgrade", at: null });
  const level = [95, 80].find((l) => (d.storagePercent ?? 0) >= l);
  if (level) out.push({ key: `storage:${level}:${vnDay(now).slice(0, 7)}`, kind: "alert", title: `Thư viện đã dùng ${d.storagePercent}% dung lượng`, body: "Xoá bớt media cũ hoặc nâng gói để tải thêm.", link: "/upgrade", at: null });
  for (const c of d.connections) {
    const platform = providerPlatform(c.provider);
    if (!platform) continue;
    const base = { kind: "alert" as const, subject: c.account_name, body: "Kết nối lại để các bài đã hẹn vẫn đăng được.", link: "/publish?tab=accounts" };
    if (c.status === "revoked") out.push({ ...base, key: `revoked:${c.id}:${c.updated_at}`, title: `Kết nối ${PLATFORM_NAME[platform]} đã ngắt`, at: c.updated_at });
    else if (c.access_expires_at) out.push({ ...base, key: `expiring:${c.id}:${c.access_expires_at}`, title: `Kết nối ${PLATFORM_NAME[platform]} hết hạn ngày ${vnDate(c.access_expires_at)}`, at: null });
  }
  for (const p of d.failed) out.push({ key: `failed:${p.id}:${p.updated_at}`, kind: "alert", title: `Bài đăng ${PLATFORM_NAME[p.platform]} bị lỗi`, subject: p.title || p.social_videos?.title, body: p.last_error ?? "", link: "/publish?tab=posts", at: p.updated_at });
  return out;
}

/** Việc đang diễn ra trước, rồi mới nhất trước. */
export const sortNotices = <T extends { at: string | null }>(items: T[]): T[] => {
  const t = (i: T) => (i.at ? Date.parse(i.at) : Infinity);
  return [...items].sort((a, b) => (t(a) === t(b) ? 0 : t(b) - t(a)));
};
