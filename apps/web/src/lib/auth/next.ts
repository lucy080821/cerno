/** Trang quay lại sau khi đăng nhập (ví dụ người được mời mở link /editor/<id> khi chưa đăng nhập). */
export const NEXT_COOKIE = "cerno_next";
/** Giá trị riêng cho đăng nhập từ admin.<tên miền gốc>. Không nằm trong ALLOWED vì đích ở host khác; chỉ `/auth/callback` hiểu nó. */
export const ADMIN_NEXT = "/admin";

// Chỉ cho quay lại những trang cần đăng nhập của chính app, tránh bị lợi dụng làm "open redirect".
const ALLOWED = [/^\/editor\/[0-9a-f-]{36}$/i, /^\/d\/[0-9a-f-]{36}$/i, /^\/dashboards$/, /^\/account$/, /^\/apps$/];

/** Trả về đường dẫn an toàn để chuyển hướng tới, hoặc null nếu không hợp lệ. */
export function safeNext(value: string | null | undefined): string | null {
  if (!value) return null;
  let v = value;
  try {
    v = decodeURIComponent(value);
  } catch {
    return null;
  }
  return ALLOWED.some((re) => re.test(v)) ? v : null;
}
