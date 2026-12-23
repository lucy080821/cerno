import { z } from "zod";
import { normalizeEmail } from "@/lib/embed/email";
import { CHANNEL_PROVIDERS } from "@/lib/plan";
import { TOUR_HREF } from "@/lib/shell/tour";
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
  /** `at` chỉ để xếp thứ tự, không phải lúc sự việc xảy ra: đừng hiện "x ngày trước". */
  undated?: boolean;
  read: boolean;
}

export interface NoticePost {
  id: string;
  platform: Platform;
  title: string | null;
  social_videos: { title: string | null } | null;
}
export type PublishedPost = NoticePost & { published_at: string; remote_url: string | null; notice: string | null; views: number | null };

export interface NoticeData {
  failed: (NoticePost & { last_error: string | null; updated_at: string })[];
  /** Quá giờ hẹn hơn 1 tiếng mà chưa xong. */
  stuck: (NoticePost & { scheduled_at: string })[];
  /** Bài đã đăng trong 14 ngày gần nhất (đủ cho cả tuần trước). */
  published: PublishedPost[];
  /** Bài đăng trong 30 ngày đã qua mốc lượt xem đầu tiên. */
  popular: PublishedPost[];
  analysisFailed: { id: string; title: string | null; kind: string; analysis_error: string | null; analysis_started_at: string }[];
  connections: { id: string; provider: string; account_name: string | null; status: string; access_expires_at: string | null; updated_at: string }[];
  /** Phần trăm dung lượng đã dùng; null = không đếm được. */
  storagePercent: number | null;
  /** Ngày hết hạn của gói Trả phí, chỉ khi đã tới lúc nhắc. */
  planUntil: string | null;
  /** Gói Trả phí đã hết hạn từ ngày này (30 ngày gần nhất). */
  planExpired: string | null;
  payment: { id: string; paid_at: string; until: string | null } | null;
  /** Lúc đợt dùng thử chung kết thúc (cả sắp tới lẫn đã qua); null nếu đang tắt hoặc người này đã mua gói. */
  trialEnds: string | null;
  /** Ngày tạo tài khoản. */
  joinedAt: string | null;
  /** Phần trăm phút nghe lời thoại của tháng; null = dùng key riêng hoặc không đếm được. */
  sttPercent: number | null;
}

const DAILY_DAYS = 7;
const TRIAL_REMIND_DAYS = 3;
/** Dùng thử đã hết thì báo trong bấy nhiêu ngày. */
const TRIAL_ENDED_DAYS = 14;
/** Tin chào mừng (kèm quick tour) chỉ hiện với tài khoản mới tạo trong bấy nhiêu ngày. */
const WELCOME_DAYS = 14;
export const VIEW_LEVELS = [1_000_000, 100_000, 10_000, 1_000];
const levelOf = (percent: number | null, levels: number[]) => levels.find((l) => (percent ?? 0) >= l);
const postTitle = (p: NoticePost) => p.title || p.social_videos?.title || null;

const dmy = (day: string) => day.split("-").reverse().join("/");
const vnDate = (iso: string) => dmy(vnDay(iso));

/** Tuần trước (thứ Hai tới Chủ nhật, giờ VN) của `now`: ngày đầu, ngày cuối và lúc tuần kết thúc. */
function lastWeek(now: Date) {
  const today = Date.parse(vnDay(now));
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  return { from: day(monday - 7 * DAY), to: day(monday - DAY), endedAt: new Date(monday - 7 * 3_600_000).toISOString() };
}

/** Sự kiện cần người dùng xử lý. Khoá đổi khi sự việc lặp lại (lỗi lần nữa, hạn mới, tháng mới) nên được báo lại là chưa đọc. */
export function autoNotices(d: NoticeData, now = new Date()): Notice[] {
  const out: Notice[] = [];
  if (d.joinedAt && Date.parse(d.joinedAt) > now.getTime() - WELCOME_DAYS * DAY)
    out.push({ key: "welcome", kind: "info", title: "Cảm ơn bạn đã chọn Cerno", body: "Chúng tôi rất biết ơn vì bạn đã tin tưởng gửi video và hình ảnh của mình ở đây. Mong Cerno giúp bạn làm nội dung nhẹ nhàng hơn mỗi ngày.\n\nBạn có muốn xem nhanh các nút chính không? Chỉ mất khoảng 1 phút.", link: TOUR_HREF, at: d.joinedAt });
  if (d.planUntil) out.push({ key: `plan:${d.planUntil}`, kind: "alert", title: `Gói Trả phí hết hạn ngày ${vnDate(d.planUntil)}`, body: "Gia hạn để giữ hạn mức hiện tại.", link: "/upgrade", at: null });
  if (d.planExpired) out.push({ key: `expired:${d.planExpired}`, kind: "alert", title: `Gói Trả phí đã hết hạn ngày ${vnDate(d.planExpired)}`, body: "Tài khoản đã về gói Miễn phí. Gia hạn để dùng lại hạn mức cũ.", link: "/upgrade", at: d.planExpired });
  // Khoá theo ngày kết thúc: admin đổi ngày thì tin cũ tự mất, tới hạn mới thì nhắc lại.
  const trialLeft = d.trialEnds ? Date.parse(d.trialEnds) - now.getTime() : null;
  if (trialLeft !== null && trialLeft >= 0 && trialLeft < (TRIAL_REMIND_DAYS + 1) * DAY)
    out.push({ key: `trial:${vnDay(d.trialEnds!)}`, kind: "alert", title: `Đợt dùng thử kết thúc hết ngày ${vnDate(d.trialEnds!)}`, body: "Sau đó tài khoản dùng hạn mức gói Miễn phí. Nâng gói để giữ hạn mức hiện tại.", link: "/upgrade", at: null });
  // Người đăng ký sau khi đợt đã hết thì chưa từng dùng thử: không báo.
  if (trialLeft !== null && trialLeft < 0 && trialLeft > -TRIAL_ENDED_DAYS * DAY && d.joinedAt && Date.parse(d.joinedAt) <= Date.parse(d.trialEnds!))
    out.push({ key: `trial-ended:${vnDay(d.trialEnds!)}`, kind: "alert", title: `Đợt dùng thử đã kết thúc ngày ${vnDate(d.trialEnds!)}`, body: "Tài khoản đã về gói Miễn phí, video và ảnh trong thư viện vẫn còn nguyên. Nâng gói để dùng lại hạn mức cũ.", link: "/upgrade", at: d.trialEnds });
  if (d.payment) out.push({ key: `paid:${d.payment.id}`, kind: "info", title: "Cảm ơn bạn đã ủng hộ Cerno", body: d.payment.until ? `Thanh toán đã thành công. Chúng tôi thật sự biết ơn vì bạn đã tin tưởng và dành sự ủng hộ này cho Cerno, và sẽ cố gắng hết sức để xứng đáng với điều đó. Gói Trả phí của bạn dùng tới ngày ${vnDate(d.payment.until)}.` : "Thanh toán đã thành công. Chúng tôi thật sự biết ơn vì bạn đã tin tưởng và dành sự ủng hộ này cho Cerno, và sẽ cố gắng hết sức để xứng đáng với điều đó.", link: null, at: d.payment.paid_at });
  const stt = levelOf(d.sttPercent, [100, 80]);
  if (stt) out.push({ key: `stt:${stt}:${vnDay(now).slice(0, 7)}`, kind: "alert", title: stt === 100 ? "Đã hết phút nghe lời thoại của tháng" : `Đã dùng ${d.sttPercent}% phút nghe lời thoại của tháng`, body: "Nâng gói hoặc gắn key ElevenLabs riêng để dùng tiếp.", link: "/upgrade", at: null });
  const level = levelOf(d.storagePercent, [95, 80]);
  if (level) out.push({ key: `storage:${level}:${vnDay(now).slice(0, 7)}`, kind: "alert", title: `Thư viện đã dùng ${d.storagePercent}% dung lượng`, body: "Xoá bớt media cũ hoặc nâng gói để tải thêm.", link: "/upgrade", at: null });
  for (const c of d.connections) {
    const platform = providerPlatform(c.provider);
    if (!platform) continue;
    const base = { kind: "alert" as const, subject: c.account_name, body: "Kết nối lại để các bài đã hẹn vẫn đăng được.", link: "/publish?tab=accounts" };
    if (c.status === "revoked") out.push({ ...base, key: `revoked:${c.id}:${c.updated_at}`, title: `Kết nối ${PLATFORM_NAME[platform]} đã ngắt`, at: c.updated_at });
    else if (c.access_expires_at) out.push({ ...base, key: `expiring:${c.id}:${c.access_expires_at}`, title: `Kết nối ${PLATFORM_NAME[platform]} hết hạn ngày ${vnDate(c.access_expires_at)}`, at: null });
  }
  for (const p of d.failed) out.push({ key: `failed:${p.id}:${p.updated_at}`, kind: "alert", title: `Bài đăng ${PLATFORM_NAME[p.platform]} bị lỗi`, subject: postTitle(p), body: p.last_error ?? "", link: "/publish?tab=posts", at: p.updated_at });
  for (const p of d.stuck) out.push({ key: `stuck:${p.id}:${p.scheduled_at}`, kind: "alert", title: `Bài đăng ${PLATFORM_NAME[p.platform]} chưa lên dù đã quá giờ hẹn`, subject: postTitle(p), body: "Mở trang trạng thái để kiểm tra bài này.", link: "/publish?tab=posts", at: p.scheduled_at });
  for (const v of d.analysisFailed) out.push({ key: `ai:${v.id}:${v.analysis_started_at}`, kind: "alert", title: "AI chưa phân tích được nội dung", subject: v.title, body: v.analysis_error ?? "", link: `/publish?${v.kind === "image" ? "tab=images&" : ""}video=${v.id}`, at: v.analysis_started_at });
  out.push(...publishedNotices(d, now));
  return out;
}

type Notice = Omit<NotificationItem, "read">;

/** Bài đã lên: gộp theo ngày; bài có lưu ý tách riêng; tổng kết tuần trước; mốc lượt xem cao nhất đã đạt. */
function publishedNotices(d: NoticeData, now: Date): Notice[] {
  const out: Notice[] = [];
  const recent = d.published.filter((p) => Date.parse(p.published_at) > now.getTime() - DAILY_DAYS * DAY);
  const days = new Map<string, PublishedPost[]>();
  for (const p of recent) {
    if (p.notice) out.push({ key: `notice:${p.id}:${p.published_at}`, kind: "alert", title: `Bài đăng ${PLATFORM_NAME[p.platform]} đã lên nhưng có lưu ý`, subject: postTitle(p), body: p.notice, link: "/publish?tab=posts", at: p.published_at });
    else days.set(vnDay(p.published_at), [...(days.get(vnDay(p.published_at)) ?? []), p]);
  }
  for (const [day, posts] of days) {
    const one = posts.length === 1 ? posts[0]! : null;
    // Khoá theo số bài: thêm bài lên trong ngày thì tin thành chưa đọc lại.
    out.push({
      key: `published:${day}:${posts.length}`,
      kind: "info",
      title: one ? `Bài đăng ${PLATFORM_NAME[one.platform]} đã lên` : `${posts.length} bài đã đăng ngày ${dmy(day)}`,
      subject: one && postTitle(one),
      body: "",
      link: one?.remote_url && isSafeLink(one.remote_url) ? one.remote_url : "/publish?tab=posts",
      at: posts.map((p) => p.published_at).sort().at(-1)!,
    });
  }

  const week = lastWeek(now);
  const done = d.published.filter((p) => vnDay(p.published_at) >= week.from && vnDay(p.published_at) <= week.to);
  if (done.length) {
    // Bài chưa có số liệu là CHƯA BIẾT, không phải 0 lượt xem.
    const seen = done.filter((p) => p.views !== null).sort((a, b) => b.views! - a.views!);
    const views = seen.reduce((t, p) => t + p.views!, 0).toLocaleString("vi-VN");
    const top = seen[0] && postTitle(seen[0]);
    out.push({
      key: `week:${week.from}`,
      kind: "info",
      title: `Tổng kết tuần ${dmy(week.from)} - ${dmy(week.to)}`,
      body: !seen.length ? `Đã đăng ${done.length} bài. Chưa có số liệu lượt xem.` : top ? `Đã đăng ${done.length} bài, ${views} lượt xem. Nhiều lượt xem nhất: ${top}` : `Đã đăng ${done.length} bài, ${views} lượt xem.`,
      link: "/publish?tab=posts",
      at: week.endedAt,
    });
  }

  for (const p of d.popular) {
    const level = VIEW_LEVELS.find((l) => (p.views ?? 0) >= l);
    if (level) out.push({ key: `views:${p.id}:${level}`, kind: "info", title: `Bài đăng ${PLATFORM_NAME[p.platform]} đạt ${level.toLocaleString("vi-VN")} lượt xem`, subject: postTitle(p), body: "", link: p.remote_url && isSafeLink(p.remote_url) ? p.remote_url : "/publish?tab=posts", at: p.published_at, undated: true });
  }
  return out;
}

/** Chưa đọc trước, rồi việc đang diễn ra, rồi mới nhất. */
export const sortNotices = <T extends { at: string | null; read: boolean }>(items: T[]): T[] => {
  const t = (i: T) => (i.at ? Date.parse(i.at) : Infinity);
  return [...items].sort((a, b) => Number(a.read) - Number(b.read) || (t(a) === t(b) ? 0 : t(b) - t(a)));
};
