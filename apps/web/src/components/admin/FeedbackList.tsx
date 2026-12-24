"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fmtDateTime } from "@/lib/admin/format";
import { FEEDBACK_LABEL, FEEDBACK_STATUS_LABEL, replyUrl, type FeedbackKind, type FeedbackRow, type FeedbackStatus } from "@/lib/feedback/feedback";
import s from "./admin.module.css";

const KIND_PILL: Record<FeedbackKind, string> = { idea: "", bug: s.pillBad!, praise: s.pillOk!, other: "" };
const NEXT: Record<FeedbackStatus, [FeedbackStatus, string][]> = {
  new: [["done", "Đánh dấu đã xử lý"], ["read", "Đánh dấu đã đọc"]],
  read: [["done", "Đánh dấu đã xử lý"], ["new", "Đánh dấu là mới"]],
  done: [["new", "Mở lại"]],
};

export function FeedbackList({ rows }: { rows: (FeedbackRow & { lostImages: number })[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<{ id: string; text: string } | null>(null);

  const mark = async (id: string, status: FeedbackStatus) => {
    setBusy(id);
    setErr(null);
    try {
      const res = await fetch("/api/admin/feedback", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) });
      if (res.ok) router.refresh();
      else setErr({ id, text: ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Không lưu được." });
    } catch {
      setErr({ id, text: "Không lưu được." });
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      {rows.map((r) => (
        <article key={r.id} className={`${s.card} ${s.fb}`}>
          <div className={s.btnRow}>
            <span className={`${s.pill} ${KIND_PILL[r.kind]}`}>{FEEDBACK_LABEL[r.kind]}</span>
            <span className={`${s.pill} ${r.status === "new" ? s.pillWarn : ""}`}>{FEEDBACK_STATUS_LABEL[r.status]}</span>
            {r.rating ? <span className={s.warnText} role="img" aria-label={`${r.rating}/5`}>{"★".repeat(r.rating) + "☆".repeat(5 - r.rating)}</span> : <span className={s.hint}>Không chấm sao</span>}
            <time className={s.hint} style={{ marginLeft: "auto" }}>{fmtDateTime(r.created_at)}</time>
          </div>
          <p className={s.fbText} data-i18n-skip>{r.message}</p>
          {r.images.length ? (
            <div className={s.btnRow}>
              {r.images.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" title="Mở ảnh cỡ đầy đủ"><img className={s.fbImg} src={u} alt={`Ảnh ${i + 1}`} loading="lazy" /></a>
              ))}
            </div>
          ) : null}
          {r.lostImages ? <span className={s.hint}>{`${r.lostImages} ảnh không tải được, thử tải lại trang.`}</span> : null}
          <div className={s.hint}>
            {r.email ? <span data-i18n-skip>{r.name ? `${r.name} · ` : ""}<a className={s.textLink} href={`mailto:${r.email}`}>{r.email}</a></span> : <span>Ẩn danh, không muốn liên hệ lại</span>}
            {r.page ? <> · <span>Gửi từ trang</span> <code data-i18n-skip>{r.page}</code></> : null}
          </div>
          <div className={s.btnRow}>
            {r.email ? <a className={`${s.btn} ${s.btnSm} ${s.btnLink}`} href={replyUrl({ ...r, email: r.email })} target="_blank" rel="noreferrer">Trả lời bằng Gmail</a> : null}
            {NEXT[r.status].map(([to, label]) => <button key={to} type="button" className={`${s.btn} ${s.btnLine} ${s.btnSm}`} disabled={busy === r.id} onClick={() => void mark(r.id, to)}>{label}</button>)}
            {err?.id === r.id ? <span role="alert" className={`${s.msg} ${s.msgBad}`}>{err.text}</span> : null}
          </div>
        </article>
      ))}
    </>
  );
}
