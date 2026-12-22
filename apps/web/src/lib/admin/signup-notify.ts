import { normalizeEmail } from "@/lib/embed/email";

/** Email nhận báo người dùng mới, lưu ở `app_config`: danh sách cách nhau dấu phẩy, hoặc `off` (không xoá dòng, cùng lý do với TRIAL_KEY). */
export const SIGNUP_NOTIFY_KEY = "SIGNUP_NOTIFY_EMAILS";
export const MAX_SIGNUP_EMAILS = 10;

/** Giá trị đang lưu → danh sách email; rỗng = đang tắt. */
export function signupEmails(value: string | null | undefined): string[] {
  return (value ?? "").split(",").map(normalizeEmail).filter((e): e is string => !!e);
}

/** Kiểm chữ admin nhập (cách nhau bằng dấu phẩy, chấm phẩy hoặc khoảng trắng). Trống = tắt. */
export function parseSignupEmails(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const parts = typeof raw === "string" ? raw.split(/[\s,;]+/).filter(Boolean) : [];
  if (!parts.length) return { ok: true, value: "off" };
  const emails = new Set<string>();
  for (const p of parts) {
    const e = normalizeEmail(p);
    if (!e) return { ok: false, error: `Email không hợp lệ: ${p.slice(0, 80)}` };
    emails.add(e);
  }
  if (emails.size > MAX_SIGNUP_EMAILS) return { ok: false, error: `Tối đa ${MAX_SIGNUP_EMAILS} email nhận.` };
  return { ok: true, value: [...emails].join(",") };
}
