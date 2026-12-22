import { toEn } from "./bilingual";

/** Email báo cho chủ workspace về bài đăng (song ngữ như thư nhắc gia hạn: tiếng Việt trên, tiếng Anh dưới). */
export interface FailedPost {
  platform: string;
  title: string;
  account: string | null;
  scheduledAt: string | null;
  reason: string | null;
}
export interface ExpiringConnection {
  platform: string;
  account: string | null;
  expiresAt: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const vn = (iso: string, time: boolean) =>
  new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}) });

function mail(to: string, subject: string, vi: { intro: string; items: string[]; more: string }, en: { intro: string; items: string[]; more: string }, link: string, off: string) {
  const offVi = `Tắt loại email này ở ${off}`;
  const offEn = `Turn this email off at ${off}`;
  const part = (p: typeof vi, foot: string) => `${p.intro}${p.items.length ? `\n\n${p.items.map((i) => `- ${i}`).join("\n")}` : ""}${p.more ? `\n${p.more}` : ""}\n\n${link}\n${foot}`;
  const html = (p: typeof vi, foot: string) =>
    `<p>${esc(p.intro)}</p>${p.items.length ? `<ul>${p.items.map((i) => `<li style="margin-bottom:8px">${esc(i)}</li>`).join("")}</ul>` : ""}${p.more ? `<p>${esc(p.more)}</p>` : ""}<p><a href="${esc(link)}">${esc(link)}</a></p><p style="font-size:12px;color:#666">${esc(foot)}</p>`;
  return {
    to,
    subject,
    text: `${part(vi, offVi)}\n\n—\n\nENGLISH VERSION\n${part(en, offEn)}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${html(vi, offVi)}<hr><p style="font-size:12px;color:#666">ENGLISH VERSION</p>${html(en, offEn)}</div>`,
  };
}

/** Quá nhiều bài lỗi cùng lúc (mất quyền một tài khoản) thì chỉ liệt kê bấy nhiêu, còn lại ghi số. */
const MAX_LISTED = 20;

export function failedPostsMail(to: string, posts: FailedPost[], origin: string) {
  const shown = posts.slice(0, MAX_LISTED);
  const rest = posts.length - shown.length;
  const line = (p: FailedPost, none: string, reason: string) =>
    `${p.title || none} · ${p.platform}${p.account ? ` (${p.account})` : ""}${p.scheduledAt ? ` · ${vn(p.scheduledAt, true)}` : ""}: ${reason}`;
  return mail(
    to,
    `${posts.length} bài đăng bị lỗi · ${posts.length} failed post${posts.length > 1 ? "s" : ""}`,
    { intro: `Cerno không đăng được ${posts.length} bài dưới đây và sẽ không tự thử lại nữa. Mở trang Trạng thái để xem và đăng lại.`, items: shown.map((p) => line(p, "(không có tên)", p.reason ?? "Không rõ lý do.")), more: rest ? `… và ${rest} bài khác.` : "" },
    { intro: `Cerno could not publish the ${posts.length > 1 ? `${posts.length} posts` : "post"} below and will not retry automatically. Open the Status page to review and post again.`, items: shown.map((p) => line(p, "(untitled)", p.reason ? toEn(p.reason) : "Unknown reason.")), more: rest ? `… and ${rest} more.` : "" },
    `${origin}/publish?tab=posts`,
    `${origin}/settings?s=notify`,
  );
}

export function expiringMail(to: string, items: ExpiringConnection[], origin: string) {
  const name = (c: ExpiringConnection) => `${c.platform}${c.account ? ` (${c.account})` : ""}`;
  return mail(
    to,
    "Kết nối sắp hết hạn · Connection about to expire",
    { intro: "Quyền đăng bài của tài khoản dưới đây sắp hết hạn. Hãy kết nối lại trước ngày đó, nếu không các bài đã hẹn sẽ không đăng được.", items: items.map((c) => `${name(c)}: hết hạn ngày ${vn(c.expiresAt, false)}`), more: "" },
    { intro: "Posting access for the account below is about to expire. Reconnect before that date, otherwise scheduled posts will fail.", items: items.map((c) => `${name(c)}: expires on ${vn(c.expiresAt, false)} (dd/mm/yyyy)`), more: "" },
    `${origin}/publish?tab=accounts`,
    `${origin}/settings?s=notify`,
  );
}

export interface PostLine {
  platform: string;
  title: string;
  account: string | null;
  at: string | null;
  /** Link bài đã đăng, ghi chú hoặc số liệu, đã là chữ thường. */
  extra?: { vi: string; en: string };
}
const postLine = (none: string, lang: "vi" | "en") => (p: PostLine) =>
  `${p.title || none} · ${p.platform}${p.account ? ` (${p.account})` : ""}${p.at ? ` · ${vn(p.at, true)}` : ""}${p.extra?.[lang] ? `: ${p.extra[lang]}` : ""}`;

/** Thư liệt kê bài đăng: chung cho báo kẹt, đăng xong, lịch hôm nay, tổng kết tuần. */
function listMail(to: string, subject: string, posts: PostLine[], vi: string, en: string, link: string, origin: string) {
  const shown = posts.slice(0, MAX_LISTED);
  const rest = posts.length - shown.length;
  return mail(
    to,
    subject,
    { intro: vi, items: shown.map(postLine("(không có tên)", "vi")), more: rest ? `… và ${rest} bài khác.` : "" },
    { intro: en, items: shown.map(postLine("(untitled)", "en")), more: rest ? `… and ${rest} more.` : "" },
    `${origin}${link}`,
    `${origin}/settings?s=notify`,
  );
}
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const stuckMail = (to: string, posts: PostLine[], origin: string) =>
  listMail(to, `${posts.length} bài quá giờ chưa đăng · ${n(posts.length, "overdue post")}`, posts, "Các bài dưới đây đã quá giờ hẹn hơn 1 tiếng mà chưa đăng xong. Hãy mở trang Trạng thái để kiểm tra.", "The posts below are more than an hour past their scheduled time and still not published. Open the Status page to check.", "/publish?tab=posts", origin);

export const publishedMail = (to: string, posts: PostLine[], origin: string) =>
  listMail(to, `Đã đăng ${posts.length} bài · ${n(posts.length, "post")} published`, posts, "Các bài dưới đây đã lên nền tảng.", "The posts below are live.", "/publish?tab=posts", origin);

export const dailyMail = (to: string, posts: PostLine[], origin: string) =>
  listMail(to, `Hôm nay còn ${posts.length} bài sẽ đăng · ${n(posts.length, "post")} going out today`, posts, "Lịch đăng còn lại của hôm nay (giờ Việt Nam):", "Remaining schedule for today (Vietnam time):", "/publish?tab=calendar", origin);

export function weeklyMail(to: string, w: { published: number; failed: number; upcoming: number; views: number | null; top: PostLine[] }, origin: string) {
  return listMail(
    to,
    `Tổng kết 7 ngày: ${w.published} bài đã đăng · Weekly summary: ${n(w.published, "post")}`,
    w.top,
    `7 ngày qua: ${w.published} bài đã đăng, ${w.failed} bài lỗi${w.views === null ? "" : `, ${w.views.toLocaleString("vi-VN")} lượt xem đã ghi nhận`}. 7 ngày tới: ${w.upcoming} bài đã hẹn.${w.top.length ? " Bài nhiều lượt xem nhất:" : ""}`,
    `Last 7 days: ${w.published} published, ${w.failed} failed${w.views === null ? "" : `, ${w.views.toLocaleString("en-US")} views recorded`}. Next 7 days: ${w.upcoming} scheduled.${w.top.length ? " Most viewed posts:" : ""}`,
    "/publish?tab=posts",
    origin,
  );
}

export const gapMail = (to: string, days: number, origin: string) =>
  listMail(to, "Lịch đăng đang trống · Your posting calendar is empty", [], `Chưa có bài nào được hẹn trong ${days} ngày tới. Chọn video trong thư viện và lên lịch để kênh không bị ngắt quãng.`, `Nothing is scheduled for the next ${n(days, "day")}. Pick a video from your library and schedule it to keep your channel active.`, "/publish", origin);

export function revokedMail(to: string, items: Omit<ExpiringConnection, "expiresAt">[], origin: string) {
  const lines = items.map((c) => `${c.platform}${c.account ? ` (${c.account})` : ""}`);
  return mail(
    to,
    "Tài khoản bị mất kết nối · Account disconnected",
    { intro: "Cerno không còn quyền đăng bài lên tài khoản dưới đây (đổi mật khẩu, gỡ quyền hoặc hết hạn). Hãy kết nối lại, nếu không các bài đã hẹn sẽ không đăng được.", items: lines, more: "" },
    { intro: "Cerno can no longer post to the account below (password change, access removed or expired). Reconnect it, otherwise scheduled posts will fail.", items: lines, more: "" },
    `${origin}/publish?tab=accounts`,
    `${origin}/settings?s=notify`,
  );
}

export function storageMail(to: string, s: { percent: number; used: string; limit: string }, origin: string) {
  return mail(
    to,
    `Thư viện đã dùng ${s.percent}% dung lượng · Storage ${s.percent}% full`,
    { intro: `Thư viện đang dùng ${s.used} trên ${s.limit}. Khi đầy, bạn không tải thêm video hay ảnh được; media đã có vẫn giữ nguyên. Hãy xóa bớt hoặc nâng gói.`, items: [], more: "" },
    { intro: `Your library uses ${s.used} of ${s.limit}. Once full, you cannot upload more videos or images; existing media stays. Delete some files or upgrade.`, items: [], more: "" },
    `${origin}/settings?s=plan`,
    `${origin}/settings?s=notify`,
  );
}
