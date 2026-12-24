"use client";

import { Fragment, useState } from "react";
import { ADMIN_ROLES, FEATURES, permsOf, ROLE_LABEL, setPerm, type RoleOverrides } from "@/lib/admin/roles";
import type { AdminMember } from "@/lib/admin/types";
import s from "./admin.module.css";

export function PermissionMatrix({ initial, members, canEdit }: { initial: RoleOverrides; members: AdminMember[]; canEdit: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = JSON.stringify(saved) !== JSON.stringify(draft);
  const granted = Object.fromEntries(ADMIN_ROLES.map((r) => [r, new Set(permsOf(r, draft))]));
  const edit = (next: RoleOverrides) => {
    setDraft(next);
    setMsg(null);
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/permissions", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ before: saved, after: draft }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) setSaved(draft);
      setMsg(res.ok ? { ok: true, text: "Đã lưu. Có hiệu lực ngay ở lần mở trang tiếp theo." } : { ok: false, text: j.error ?? "Không lưu được." });
    } catch {
      setMsg({ ok: false, text: "Không lưu được." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.section}>
      <div className={s.tableWrap}>
        <table className={`${s.table} ${s.matrix}`}>
          <thead>
            <tr>
              <th scope="col">Tính năng</th>
              {ADMIN_ROLES.map((r) => {
                const people = members.filter((m) => m.role === r);
                return <th key={r} scope="col" title={people.map((m) => m.email).join(", ")}>{ROLE_LABEL[r]}<small>{`${people.length} người`}</small></th>;
              })}
            </tr>
          </thead>
          <tbody>
            {FEATURES.map((f, i) => (
              <Fragment key={f.perm}>
                {f.group !== FEATURES[i - 1]?.group ? <tr className={s.matrixGroup}><th scope="colgroup" colSpan={ADMIN_ROLES.length + 1}>{f.group}</th></tr> : null}
                <tr>
                  <th scope="row" className={f.needs ? s.matrixSub : undefined}>{f.label}{f.pii ? <span className={`${s.pill} ${s.pillWarn}`}>Có thông tin khách</span> : null}</th>
                  {ADMIN_ROLES.map((r) => (
                    <td key={r}>
                      <input
                        type="checkbox"
                        aria-label={`${ROLE_LABEL[r]}: ${f.label}`}
                        data-i18n-skip
                        checked={granted[r]!.has(f.perm)}
                        disabled={!canEdit || busy || r === "owner" || f.ownerOnly}
                        onChange={(e) => edit(setPerm(draft, r, f.perm, e.target.checked))}
                      />
                    </td>
                  ))}
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {msg ? <div role="status" className={`${s.msg} ${msg.ok ? s.msgOk : s.msgBad}`}>{msg.text}</div> : null}
      {canEdit ? (
        <div className={s.btnRow}>
          <button type="button" className={s.btn} disabled={busy || !changed} onClick={() => void save()}>{busy ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" className={`${s.btn} ${s.btnLine}`} disabled={busy || !changed} onClick={() => edit(saved)}>Bỏ thay đổi</button>
          <button type="button" className={`${s.btn} ${s.btnLine}`} disabled={busy || !Object.keys(draft).length} onClick={() => edit({})}>Về mặc định</button>
        </div>
      ) : <span className={s.hint}>Chỉ chủ sở hữu được sửa phân quyền.</span>}
    </div>
  );
}
