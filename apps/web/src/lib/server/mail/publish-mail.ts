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
  const part = (p: typeof vi, foot: string) => `${p.intro}\n\n${p.items.map((i) => `- ${i}`).join("\n")}${p.more ? `\n${p.more}` : ""}\n\n${link}\n${foot}`;
  const html = (p: typeof vi, foot: string) =>
    `<p>${esc(p.intro)}</p><ul>${p.items.map((i) => `<li style="margin-bottom:8px">${esc(i)}</li>`).join("")}</ul>${p.more ? `<p>${esc(p.more)}</p>` : ""}<p><a href="${esc(link)}">${esc(link)}</a></p><p style="font-size:12px;color:#666">${esc(foot)}</p>`;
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
