/**
 * Vai trò admin và quyền. Bảng quyền là nguồn duy nhất (giao diện ẩn nút, API kiểm lại bằng cùng hàm `can`).
 *  - owner: mọi thứ, kể cả thêm/bớt admin.
 *  - admin: xem + đổi gói workspace + chỉnh đợt dùng thử + xem nhật ký.
 *  - support: xem + đổi gói workspace (hỗ trợ khách).
 *  - viewer: chỉ xem.
 */
export const ADMIN_ROLES = ["owner", "admin", "support", "viewer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export type AdminPermission = "view" | "plan.edit" | "trial.edit" | "audit.view" | "team.manage";

const MATRIX: Record<AdminPermission, readonly AdminRole[]> = {
  view: ["owner", "admin", "support", "viewer"],
  "plan.edit": ["owner", "admin", "support"],
  "trial.edit": ["owner", "admin"],
  "audit.view": ["owner", "admin"],
  "team.manage": ["owner"],
};

export const ROLE_LABEL: Record<AdminRole, string> = { owner: "Chủ sở hữu", admin: "Quản trị", support: "Hỗ trợ", viewer: "Chỉ xem" };

export function isAdminRole(v: unknown): v is AdminRole {
  return typeof v === "string" && (ADMIN_ROLES as readonly string[]).includes(v);
}

export function can(role: AdminRole | null | undefined, perm: AdminPermission): boolean {
  return !!role && MATRIX[perm].includes(role);
}
