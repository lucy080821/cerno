"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/DialogProvider";
import { ADMIN_ROLES, ROLE_LABEL } from "@/lib/admin/roles";
import { fmtDateTime } from "@/lib/admin/format";
import type { AdminMember } from "@/lib/admin/types";
import { Icon } from "./icons";
import s from "./admin.module.css";

export function TeamPanel({ members, selfId, canManage }: { members: AdminMember[]; selfId: string; canManage: boolean }) {
  const dialog = useDialog();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("viewer");
  const [busy, setBusy] = useState(false);

  const call = async (method: string, url: string, body?: unknown) => {
    setBusy(true);
    try {
      const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        await dialog.alert({ title: "Không thực hiện được", message: j.error ?? "Lỗi không rõ." });
        return false;
      }
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.section}>
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead><tr><th>Email</th><th>Vai trò</th><th>Thêm lúc</th><th /></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.user_id}>
                <td>{m.email}{m.user_id === selfId ? <span className={s.pill}> bạn</span> : null}</td>
                <td>
                  {canManage ? (
                    <select className={s.plain} style={{ height: 34, width: 150 }} value={m.role} disabled={busy} onChange={(e) => call("PATCH", "/api/admin/team", { userId: m.user_id, role: e.target.value })}>
                      {ADMIN_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  ) : ROLE_LABEL[m.role as keyof typeof ROLE_LABEL] ?? m.role}
                </td>
                <td className={s.muted}>{fmtDateTime(m.created_at)}</td>
                <td className={s.num}>
                  {canManage ? (
                    <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} disabled={busy} onClick={async () => {
                      if (await dialog.confirm({ title: "Xoá quyền admin?", message: m.email, confirmText: "Xoá", tone: "danger" })) await call("DELETE", `/api/admin/team?id=${m.user_id}`);
                    }}>Xoá</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canManage ? (
        <div className={s.form}>
          <div className={s.field}>
            <label htmlFor="adm-email">Thêm admin (chưa có tài khoản thì tự tạo)</label>
            <div className={s.input}>
              <Icon name="mail" />
              <input id="adm-email" type="email" placeholder="email@vi-du.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <div className={s.field}>
            <label htmlFor="adm-role">Vai trò</label>
            <select id="adm-role" className={s.plain} value={role} onChange={(e) => setRole(e.target.value)}>
              {ADMIN_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <span className={s.hint}>Người được thêm chỉ đăng ký được thiết bị xác thực khi owner mở cửa sổ đăng ký bằng SQL (docs/admin-panel.md).</span>
          </div>
          <div className={s.btnRow}>
            <button type="button" className={s.btn} disabled={busy || !email} onClick={async () => { if (await call("POST", "/api/admin/team", { email, role })) setEmail(""); }}>Thêm admin</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
