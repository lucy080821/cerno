"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { createClient } from "@/lib/supabase/client";
import { ROLE_LABEL, type AdminRole } from "@/lib/admin/roles";
import { Icon } from "./icons";
import s from "./admin.module.css";

const GROUPS: { label: string; items: { href: string; label: string; icon: string }[] }[] = [
  {
    label: "Giám sát",
    items: [
      { href: "/admin", label: "Tổng quan", icon: "home" },
      { href: "/admin/revenue", label: "Doanh thu và gói", icon: "money" },
      { href: "/admin/users", label: "Người dùng", icon: "users" },
      { href: "/admin/usage", label: "Sử dụng sản phẩm", icon: "pulse" },
      { href: "/admin/infra", label: "Hạ tầng và chi phí", icon: "server" },
    ],
  },
  {
    label: "Quản lý",
    items: [
      { href: "/admin/workspaces", label: "Workspace", icon: "folder" },
      { href: "/admin/settings", label: "Cài đặt", icon: "gear" },
    ],
  },
];

type Theme = "dark" | "light";
const KEY = "cerno-admin-theme";

export function AdminShell({ email, role, children }: { email: string; role: AdminRole; children: ReactNode }) {
  const path = usePathname() ?? "/admin";
  const [theme, setTheme] = useState<Theme>("dark");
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
  return (
    <div className={s.root} data-theme={theme}>
      <div className={s.window}>
        <aside className={s.side}>
          <div className={s.brand}>
            <LogoMark size={28} />
            <div>
              Cerno
              <small>Quản trị</small>
            </div>
          </div>
          <div className={s.profile}>
            <div className={s.avatar}>{(email[0] ?? "?").toUpperCase()}</div>
            <div>
              <b>{email}</b>
              <span>{ROLE_LABEL[role]}</span>
            </div>
          </div>
          <form className={s.search} action="/admin/workspaces" method="get">
            <Icon name="search" />
            <input name="q" placeholder="Tìm workspace, email chủ…" aria-label="Tìm workspace" maxLength={80} />
          </form>
          {GROUPS.map((g) => (
            <div key={g.label} className={s.navGroup}>
              <div className={s.navLabel}>{g.label}</div>
              {g.items.map((i) => (
                <Link key={i.href} href={i.href} className={`${s.nav} ${on(i.href) ? s.navOn : ""}`}>
                  <Icon name={i.icon} />
                  {i.label}
                </Link>
              ))}
            </div>
          ))}
          <div className={s.sideFoot}>
            <button type="button" className={s.ghost} onClick={flip}>
              <Icon name={theme === "dark" ? "sun" : "moon"} />
              {theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}
            </button>
            <button type="button" className={s.ghost} onClick={signOut}>
              <Icon name="out" />
              Đăng xuất
            </button>
          </div>
        </aside>
        <main className={s.main}>{children}</main>
      </div>
    </div>
  );
}
