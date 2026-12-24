"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { createClient } from "@/lib/supabase/client";
import { can, ROLE_LABEL, type AdminPermission, type AdminRole } from "@/lib/admin/roles";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { Icon } from "./icons";
import s from "./admin.module.css";
import q from "./sql.module.css";

const GROUPS: { label: string; items: { href: string; label: string; icon: string; perm?: AdminPermission }[] }[] = [
  {
    label: "Giám sát",
    items: [
      { href: "/admin", label: "Tổng quan", icon: "home" },
      { href: "/admin/revenue", label: "Doanh thu và gói", icon: "money" },
      { href: "/admin/users", label: "Người dùng", icon: "users" },
      { href: "/admin/usage", label: "Sử dụng sản phẩm", icon: "pulse" },
      { href: "/admin/claude", label: "Claude API", icon: "spark" },
      { href: "/admin/infra", label: "Hạ tầng và chi phí", icon: "server" },
      { href: "/admin/reports", label: "Báo cáo phân tích", icon: "chart", perm: "report.view" },
      { href: "/admin/sql", label: "Truy vấn SQL", icon: "db", perm: "sql.run" },
    ],
  },
  {
    label: "Quản lý",
    items: [
      { href: "/admin/workspaces", label: "Workspace", icon: "folder" },
      { href: "/admin/notifications", label: "Gửi thông báo", icon: "bell" },
      { href: "/admin/settings", label: "Cài đặt", icon: "gear" },
    ],
  },
];

type Theme = "dark" | "light";
const KEY = "cerno-admin-theme";

export function AdminShell({ email, role, name, avatarUrl, children }: { email: string; role: AdminRole; name: string; avatarUrl: string | null; children: ReactNode }) {
  const path = usePathname() ?? "/admin";
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  const flip = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem(KEY, next);
  };
  const signOut = async () => {
    await createClient().auth.signOut();
    window.location.reload();
  };
  const on = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`));
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => can(role, i.perm ?? "view")) })).filter((g) => g.items.length);
  // Trình SQL phủ kín màn hình, luôn tối: thanh bên thu còn cột biểu tượng để nhường chỗ cho trình soạn.
  if (path === "/admin/sql" && can(role, "sql.run")) {
    return (
      <div className={`${s.root} ${q.desk}`} data-theme="dark">
        <div className={q.window}>
          <nav className={q.rail} aria-label="Trang quản trị">
            <LogoMark size={30} />
            {groups.flatMap((g) => g.items).map((i) => (
              <Link key={i.href} href={i.href} className={`${q.railBtn} ${on(i.href) ? q.railOn : ""}`} title={i.label} aria-label={i.label} aria-current={on(i.href) ? "page" : undefined}>
                <Icon name={i.icon} />
              </Link>
            ))}
            <span className={q.grow} />
            <button type="button" className={q.railBtn} onClick={signOut} title="Đăng xuất" aria-label="Đăng xuất"><Icon name="out" /></button>
          </nav>
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className={s.root} data-theme={theme}>
      <div className={s.window}>
        <aside className={s.rail}>
          <div className={`${s.brand} ${s.railHead}`}>
            <LogoMark size={30} />
            <div>
              Cerno
              <small>Quản trị</small>
            </div>
          </div>
          {groups.map((g) => (
            <div key={g.label} style={{ display: "contents" }}>
              <div className={s.navLabel}>{g.label}</div>
              {g.items.map((i) => (
                <Link key={i.href} href={i.href} className={`${s.railBtn} ${on(i.href) ? s.railOn : ""}`}>
                  <Icon name={i.icon} />
                  {i.label}
                </Link>
              ))}
            </div>
          ))}
          <div className={s.railFoot}>
            <button type="button" className={s.railBtn} onClick={flip}>
              <Icon name={theme === "dark" ? "sun" : "moon"} />
              {theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}
            </button>
            <button type="button" className={s.railBtn} onClick={signOut}>
              <Icon name="out" />
              Đăng xuất
            </button>
            <div className={s.who} data-i18n-skip>
              <div className={s.avatar}>
                {avatarUrl ? <img src={avatarUrl} alt="" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (name[0] ?? email[0] ?? "?").toUpperCase()}
              </div>
              <div>
                <b>{name}</b>
                <span>{email}</span>
              </div>
            </div>
          </div>
        </aside>
        <div className={s.stage}>
          <header className={s.topbar}>
            {can(role, "view") ? <form className={s.searchPill} action="/admin/workspaces" method="get">
                <Icon name="search" />
                <input name="q" placeholder="Tìm workspace, email chủ…" aria-label="Tìm workspace" maxLength={80} />
              </form> : null}
            <div className={s.topRight}>
              <LangSwitch />
              <span className={s.chipTop}>{ROLE_LABEL[role]}</span>
              <button type="button" className={s.iconBtn} onClick={flip} title={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"} aria-label={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}>
                <Icon name={theme === "dark" ? "sun" : "moon"} />
              </button>
            </div>
          </header>
          <main className={s.main}>{children}</main>
        </div>
      </div>
    </div>
  );
}
