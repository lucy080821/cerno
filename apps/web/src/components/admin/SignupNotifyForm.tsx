"use client";

import { useState } from "react";
import { MAX_SIGNUP_EMAILS } from "@/lib/admin/signup-notify";
import { Icon } from "./icons";
import s from "./admin.module.css";

export function SignupNotifyForm({ initial, canEdit }: { initial: string; canEdit: boolean }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (emails: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/signup-notify", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ emails }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; value?: string };
      if (!res.ok) setMsg({ ok: false, text: j.error ?? "Không lưu được." });
      else setMsg({ ok: true, text: j.value === "off" ? "Đã tắt email báo người dùng mới." : "Đã bật email báo người dùng mới." });
    } catch {
      setMsg({ ok: false, text: "Không lưu được." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={s.form} onSubmit={(e) => { e.preventDefault(); void save(value); }}>
      <div className={s.field}>
        <label htmlFor="signup-emails">Email nhận thông báo</label>
        <div className={s.input}>
          <Icon name="mail" />
          <input id="signup-emails" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit || busy} placeholder="a@example.com, b@example.com" />
        </div>
        <span className={s.hint}>{`Nhiều email thì cách nhau bằng dấu phẩy, tối đa ${MAX_SIGNUP_EMAILS}. Để trống và bấm Lưu để tắt.`}</span>
      </div>
      {msg ? <div role="status" className={`${s.msg} ${msg.ok ? s.msgOk : s.msgBad}`}>{msg.text}</div> : null}
      {canEdit ? (
        <div className={s.btnRow}>
          <button type="submit" className={s.btn} disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" className={`${s.btn} ${s.btnLine}`} disabled={busy} onClick={() => void save("")}>Tắt thông báo</button>
        </div>
      ) : (
        <span className={s.hint}>Vai trò của bạn chỉ được xem.</span>
      )}
    </form>
  );
}
