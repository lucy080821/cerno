"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { Icon } from "./icons";
import s from "./admin.module.css";

export function TrialForm({ initial, canEdit }: { initial: string; canEdit: boolean }) {
  const dialog = useDialog();
  const [value, setValue] = useState(/^\d{4}-\d{2}-\d{2}$/.test(initial) ? initial : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (until: string) => {
    if (busy) return;
    if (until === "" && !(await dialog.confirm({ title: "Tắt đợt dùng thử?", message: "Mọi workspace gói Miễn phí sẽ lập tức bị áp hạn mức Miễn phí (1 kênh, 300 MB). Media đã có vẫn giữ nhưng không thêm được khi vượt hạn mức.", confirmText: "Tắt", tone: "danger" }))) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/trial", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ until }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; value?: string };
      if (!res.ok) setMsg({ ok: false, text: j.error ?? "Không lưu được." });
      else {
        setMsg({ ok: true, text: j.value === "off" ? "Đã tắt đợt dùng thử." : `Đã đặt dùng thử tới hết ngày ${j.value}. Có hiệu lực trong tối đa 1 phút.` });
        setValue(j.value === "off" ? "" : (j.value ?? ""));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.form}>
      <div className={s.field}>
        <label htmlFor="trial">Dùng thử gói Trả phí cho MỌI workspace tới hết ngày</label>
        <div className={s.input}>
          <Icon name="calendar" />
          <input id="trial" type="date" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit || busy} />
        </div>
        <span className={s.hint}>Giờ Việt Nam. Để trống và bấm Lưu để tắt. Tối đa 1 năm kể từ hôm nay.</span>
      </div>
      {msg ? <div className={`${s.msg} ${msg.ok ? s.msgOk : s.msgBad}`}>{msg.text}</div> : null}
      {canEdit ? (
        <div className={s.btnRow}>
          <button type="button" className={s.btn} disabled={busy} onClick={() => save(value)}>{busy ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" className={`${s.btn} ${s.btnLine}`} disabled={busy} onClick={() => save("")}>Tắt đợt dùng thử</button>
        </div>
      ) : (
        <span className={s.hint}>Vai trò của bạn chỉ được xem.</span>
      )}
    </div>
  );
}
