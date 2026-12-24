/**
 * Vai trò admin và quyền. Bảng quyền là nguồn duy nhất (giao diện ẩn nút, API kiểm lại bằng cùng hàm `can`).
 *  - owner: mọi thứ, kể cả thêm/bớt admin.
 *  - admin: xem + đổi gói workspace + chỉnh đợt dùng thử + email báo người dùng mới + gửi thông báo + xem nhật ký.
 *  - support: xem + đổi gói workspace (hỗ trợ khách).
 *  - billing: xem + đổi gói (kế toán, đối soát thanh toán).
 *  - auditor: xem + xem nhật ký.
 *  - analyst: chỉ dùng trình SQL và báo cáo phân tích trên dữ liệu đã che (schema `analytics`), KHÔNG xem các trang khác vì chúng hiện email và tên workspace.
 *  - viewer: chỉ xem.
 */
export const ADMIN_ROLES = ["owner", "admin", "support", "billing", "auditor", "analyst", "viewer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export type AdminPermission = "view" | "plan.edit" | "trial.edit" | "signup.edit" | "notify.edit" | "audit.view" | "team.manage" | "sql.run" | "report.view";

const MATRIX: Record<AdminPermission, readonly AdminRole[]> = {
  view: ["owner", "admin", "support", "billing", "auditor", "viewer"],
  "plan.edit": ["owner", "admin", "support", "billing"],
  "trial.edit": ["owner", "admin"],
  "signup.edit": ["owner", "admin"],
  "notify.edit": ["owner", "admin"],
  "audit.view": ["owner", "admin", "auditor"],
  "team.manage": ["owner"],
  "sql.run": ["owner", "analyst"],
  "report.view": ADMIN_ROLES,
};

export const ROLE_LABEL: Record<AdminRole, string> = { owner: "Chủ sở hữu", admin: "Quản trị", support: "Hỗ trợ", billing: "Kế toán", auditor: "Kiểm toán", analyst: "Phân tích dữ liệu", viewer: "Chỉ xem" };

export function isAdminRole(v: unknown): v is AdminRole {
  return typeof v === "string" && (ADMIN_ROLES as readonly string[]).includes(v);
}

export function can(role: AdminRole | null | undefined, perm: AdminPermission): boolean {
  return !!role && MATRIX[perm].includes(role);
}
