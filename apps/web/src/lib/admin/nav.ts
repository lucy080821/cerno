import type { AdminPermission } from "./roles";

/** Thanh bên trang quản trị; trang đầu tiên được phép xem cũng là nơi `/admin` chuyển tới. */
export const ADMIN_NAV: { label: string; items: { href: string; label: string; icon: string; perm: AdminPermission }[] }[] = [
  {
    label: "Giám sát",
    items: [
      { href: "/admin", label: "Tổng quan", icon: "home", perm: "overview.view" },
      { href: "/admin/revenue", label: "Doanh thu và gói", icon: "money", perm: "revenue.view" },
      { href: "/admin/users", label: "Người dùng", icon: "users", perm: "users.view" },
      { href: "/admin/usage", label: "Sử dụng sản phẩm", icon: "pulse", perm: "usage.view" },
      { href: "/admin/claude", label: "Claude API", icon: "spark", perm: "claude.view" },
      { href: "/admin/infra", label: "Hạ tầng và chi phí", icon: "server", perm: "infra.view" },
      { href: "/admin/reports", label: "Báo cáo phân tích", icon: "chart", perm: "report.view" },
      { href: "/admin/sql", label: "Truy vấn SQL", icon: "db", perm: "sql.run" },
    ],
  },
  {
    label: "Quản lý",
    items: [
      { href: "/admin/workspaces", label: "Workspace", icon: "folder", perm: "workspaces.view" },
      { href: "/admin/notifications", label: "Gửi thông báo", icon: "bell", perm: "notify.view" },
      { href: "/admin/feedback", label: "Góp ý của khách", icon: "mail", perm: "feedback.view" },
      { href: "/admin/settings", label: "Cài đặt", icon: "gear", perm: "settings.view" },
    ],
  },
];
