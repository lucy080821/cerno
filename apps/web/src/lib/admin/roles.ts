/**
 * Vai trò admin và quyền. `FEATURES` là nguồn duy nhất: thanh bên, trang, API và bảng phân quyền đều đọc từ đây.
 * `roles` là mặc định; chủ sở hữu đổi được ở Cài đặt → Phân quyền, chỉ các ô KHÁC mặc định được lưu (`ROLE_PERMS_KEY` trong `app_config`).
 * Chủ sở hữu luôn có mọi quyền để không ai tự khoá mình ra ngoài.
 */
// Thêm vai trò thì sửa cả ràng buộc `admin_users_role_check` bằng migration mới (gần nhất: 0055).
export const ADMIN_ROLES = ["owner", "admin", "support", "billing", "marketing", "tech", "auditor", "analyst", "viewer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROLE_LABEL: Record<AdminRole, string> = { owner: "Chủ sở hữu", admin: "Quản trị", support: "Hỗ trợ", billing: "Kế toán", marketing: "Marketing", tech: "Kỹ thuật", auditor: "Kiểm toán", analyst: "Phân tích dữ liệu", viewer: "Chỉ xem" };

export type AdminPermission =
  | "overview.view" | "revenue.view" | "users.view" | "usage.view" | "claude.view" | "infra.view" | "report.view" | "sql.run"
  | "workspaces.view" | "plan.edit" | "notify.view" | "notify.edit" | "feedback.view"
  | "settings.view" | "trial.edit" | "signup.edit" | "audit.view" | "team.manage";

// Mặc định analyst không vào các trang này: nhiều trang hiện email và tên workspace thật. Marketing và kỹ thuật chỉ có trang đúng việc của họ.
const STAFF: readonly AdminRole[] = ["owner", "admin", "support", "billing", "auditor", "viewer"];

export type Feature = {
  perm: AdminPermission;
  group: string;
  label: string;
  roles: readonly AdminRole[];
  /** Quyền phải có trước (không mở được trang thì không dùng được nút trong trang). */
  needs?: AdminPermission;
  /** Trang hiện email hoặc tên workspace thật của khách. */
  pii?: true;
  /** Chỉ chủ sở hữu, không cấp cho vai trò khác: ai có quyền này thì tự nâng quyền cho mình được. */
  ownerOnly?: true;
};

export const FEATURES: readonly Feature[] = [
  { perm: "overview.view", group: "Giám sát", label: "Tổng quan", roles: [...STAFF, "marketing", "tech"] },
  { perm: "revenue.view", group: "Giám sát", label: "Doanh thu và gói", roles: STAFF },
  { perm: "users.view", group: "Giám sát", label: "Người dùng", roles: STAFF, pii: true },
  { perm: "usage.view", group: "Giám sát", label: "Sử dụng sản phẩm", roles: [...STAFF, "marketing", "tech"] },
  { perm: "claude.view", group: "Giám sát", label: "Claude API", roles: [...STAFF, "tech"], pii: true },
  { perm: "infra.view", group: "Giám sát", label: "Hạ tầng và chi phí", roles: [...STAFF, "tech"], pii: true },
  { perm: "report.view", group: "Giám sát", label: "Báo cáo phân tích", roles: ADMIN_ROLES },
  { perm: "sql.run", group: "Giám sát", label: "Truy vấn SQL", roles: ["owner", "analyst"] },
  { perm: "workspaces.view", group: "Quản lý", label: "Xem workspace", roles: STAFF, pii: true },
  { perm: "plan.edit", group: "Quản lý", label: "Đổi gói workspace", roles: ["owner", "admin", "support", "billing"], needs: "workspaces.view" },
  { perm: "notify.view", group: "Quản lý", label: "Xem tin đã gửi", roles: [...STAFF, "marketing"], pii: true },
  { perm: "notify.edit", group: "Quản lý", label: "Gửi và thu hồi tin", roles: ["owner", "admin", "marketing"], needs: "notify.view" },
  { perm: "feedback.view", group: "Quản lý", label: "Đọc và xử lý góp ý", roles: ["owner", "admin", "support"], pii: true },
  { perm: "settings.view", group: "Cài đặt", label: "Xem cài đặt", roles: STAFF },
  { perm: "trial.edit", group: "Cài đặt", label: "Đổi đợt dùng thử", roles: ["owner", "admin"], needs: "settings.view" },
  { perm: "signup.edit", group: "Cài đặt", label: "Đổi email báo người dùng mới", roles: ["owner", "admin"], needs: "settings.view" },
  { perm: "audit.view", group: "Cài đặt", label: "Xem nhật ký thao tác", roles: ["owner", "admin", "auditor"], needs: "settings.view" },
  { perm: "team.manage", group: "Cài đặt", label: "Thêm, xoá admin và sửa phân quyền", roles: ["owner"], ownerOnly: true },
];

/** Các ô khác mặc định. */
export type RoleOverrides = Partial<Record<AdminRole, Partial<Record<AdminPermission, boolean>>>>;
export const ROLE_PERMS_KEY = "ADMIN_ROLE_PERMS";

export function isAdminRole(v: unknown): v is AdminRole {
  return typeof v === "string" && (ADMIN_ROLES as readonly string[]).includes(v);
}

/** Dạng chuẩn (thứ tự cố định, bỏ ô trùng mặc định, bỏ chủ sở hữu và khoá lạ) nên so sánh được bằng JSON. Không phải object thì null. */
export function parseOverrides(raw: unknown): RoleOverrides | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const out: RoleOverrides = {};
  for (const role of ADMIN_ROLES) {
    const cells = (raw as Record<string, unknown>)[role];
    if (role === "owner" || typeof cells !== "object" || cells === null) continue;
    for (const f of FEATURES) {
      const v = (cells as Record<string, unknown>)[f.perm];
      if (!f.ownerOnly && typeof v === "boolean" && v !== f.roles.includes(role)) (out[role] ??= {})[f.perm] = v;
    }
  }
  return out;
}

/** Quyền thật của một vai trò. */
export function permsOf(role: AdminRole, overrides: RoleOverrides): AdminPermission[] {
  if (role === "owner") return FEATURES.map((f) => f.perm);
  const on = FEATURES.filter((f) => !f.ownerOnly && (overrides[role]?.[f.perm] ?? f.roles.includes(role)));
  return on.filter((f) => !f.needs || on.some((p) => p.perm === f.needs)).map((f) => f.perm);
}

/** Bật/tắt một ô: bật thì bật luôn quyền cần có trước, tắt thì tắt luôn các quyền dựa vào nó. */
export function setPerm(overrides: RoleOverrides, role: AdminRole, perm: AdminPermission, on: boolean): RoleOverrides {
  const linked = FEATURES.filter((f) => f.perm === perm || (on ? FEATURES.some((x) => x.perm === perm && x.needs === f.perm) : f.needs === perm));
  return parseOverrides({ ...overrides, [role]: { ...overrides[role], ...Object.fromEntries(linked.map((f) => [f.perm, on])) } })!;
}

export function can(who: { perms: readonly AdminPermission[] } | null | undefined, perm: AdminPermission): boolean {
  return !!who && who.perms.includes(perm);
}
