import type { XCell } from "@/lib/samples/xlsx";
import { z } from "zod";

/** Loại góp ý: thứ tự này là thứ tự nút trong hộp thoại. */
export const FEEDBACK_KINDS = ["idea", "bug", "praise", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_LABEL: Record<FeedbackKind, string> = {
  idea: "Ý tưởng, đề xuất",
  bug: "Báo lỗi",
  praise: "Khen",
  other: "Khác",
};

export const MAX_FEEDBACK_CHARS = 4000;
export const MAX_FEEDBACK_IMAGES = 10;
/** Mỗi ảnh sau khi trình duyệt nén: 10 ảnh vẫn lọt giới hạn 25 MB một thư của Gmail (base64 phình thêm 1/3). */
export const MAX_FEEDBACK_IMAGE_BYTES = 1.5 * 1024 * 1024;

/** Ảnh đính kèm tự xoá sau số ngày này (cron /api/cron/reports), phần chữ giữ lại. */
export const FEEDBACK_IMAGE_DAYS = 180;

export const FEEDBACK_STATUSES = ["new", "read", "done"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = { new: "Mới", read: "Đã đọc", done: "Đã xử lý" };

/** Một góp ý trên trang quản trị. `email`, `name` trống = người gửi không cho liên hệ lại. `images` là link xem. */
export interface FeedbackRow {
  id: string;
  created_at: string;
  kind: FeedbackKind;
  rating: number | null;
  message: string;
  name: string | null;
  email: string | null;
  page: string | null;
  status: FeedbackStatus;
  images: string[];
}

/** Bảng để xuất Excel (dòng đầu là tiêu đề), không gồm ảnh. Giờ Việt Nam. */
export function feedbackSheet(rows: readonly Omit<FeedbackRow, "images">[]): XCell[][] {
  return [
    ["Thời gian", "Loại", "Số sao", "Nội dung", "Tên", "Email", "Trang", "Trạng thái"],
    ...rows.map((r): XCell[] => [new Date(Date.parse(r.created_at) + 7 * 3600_000), FEEDBACK_LABEL[r.kind], r.rating, r.message, r.email ? r.name : "Ẩn danh", r.email, r.page, FEEDBACK_STATUS_LABEL[r.status]]),
  ];
}

/** Mở Gmail với sẵn người nhận, tiêu đề và trích lời góp ý (cắt ngắn vì địa chỉ web có giới hạn độ dài). */
export function replyUrl(f: { email: string; message: string }): string {
  const cut = [...f.message];
  const quote = (cut.length > 500 ? `${cut.slice(0, 500).join("")}…` : f.message).replace(/^/gm, "> ");
  return `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to: f.email, su: "Cerno trả lời góp ý của bạn", body: `\n\n${quote}` })}`;
}

export const FeedbackInput = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  message: z.string().trim().min(1).max(MAX_FEEDBACK_CHARS),
  /** Đường dẫn trang đang mở; máy chủ bỏ tham số và cắt ngắn. */
  page: z.string().max(2000).optional(),
  /** Cho phép Cerno trả lời qua email đăng nhập. */
  contact: z.boolean().optional(),
});
export type FeedbackInput = z.infer<typeof FeedbackInput>;

/** Chỉ giữ phần đường dẫn (bỏ tham số, mảnh #) để không lưu nhầm mã/khoá nằm trên URL. */
export function cleanPage(page: string | undefined): string | null {
  if (!page) return null;
  const path = page.split(/[?#]/)[0].replace(/[^\w\-./[\]]/g, "");
  if (!path.startsWith("/")) return null;
  return path.slice(0, 300);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** Thư báo cho chủ Cerno khi có góp ý mới. Mọi chữ do người dùng gõ đều được thoát HTML. */
export function feedbackEmail(f: { kind: FeedbackKind; rating?: number | null; message: string; page: string | null; email: string | null; name: string | null }) {
  const stars = f.rating ? `${"★".repeat(f.rating)}${"☆".repeat(5 - f.rating)} (${f.rating}/5)` : "Không chấm";
  const who = [f.name, f.email].filter(Boolean).join(" · ") || "Ẩn danh (không cho liên hệ lại)";
  const rows: [string, string][] = [
    ["Loại", FEEDBACK_LABEL[f.kind]],
    ["Mức hữu ích", stars],
    ["Người gửi", who],
    ["Trang", f.page ?? "—"],
  ];
  const subject = `[Góp ý Cerno] ${FEEDBACK_LABEL[f.kind]}${f.rating ? ` · ${f.rating}/5` : ""}`;
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${f.message}`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#14162b">
<table style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5d6782">${esc(k)}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`).join("")}</table>
<p style="white-space:pre-wrap;margin-top:14px;padding:12px;border-left:3px solid #2563eb;background:#f4f5fa">${esc(f.message)}</p>
</div>`;
  return { subject, text, html };
}
