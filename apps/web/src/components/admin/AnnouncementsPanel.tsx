"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/DialogProvider";
import { fmtDateTime, fmtNum, pct } from "@/lib/admin/format";
import {
  ANNOUNCEMENT_KINDS, AUDIENCES, AUDIENCE_LABEL, DEFAULT_DAYS, KIND_LABEL, MAX_BODY, MAX_TARGET_USERS, MAX_TITLE, STATE_LABEL, announcementState,
  type AnnouncementKind, type AnnouncementRow, type AnnouncementState, type Audience,
} from "@/lib/notifications";
import { PLATFORM_NAME, PLATFORM_PROVIDER, VISIBLE_PLATFORMS, isoToVnLocal, providerPlatform, vnLocalToIso } from "@/lib/publish/types";
import s from "./admin.module.css";

const EMPTY = { kind: "news" as AnnouncementKind, title: "", body: "", title_en: "", body_en: "", link: "", audience: "all" as Audience, target_provider: PLATFORM_PROVIDER[VISIBLE_PLATFORMS[0]!], emails: "", publish: "", expires: "" };
type Draft = typeof EMPTY;

const PILL: Record<AnnouncementState, string> = { live: s.pillOk!, scheduled: s.pillWarn!, expired: "", revoked: s.pillBad! };
const platformOf = (provider: string | null) => {
  const p = provider && providerPlatform(provider);
  return p ? PLATFORM_NAME[p] : "";
};

export function AnnouncementsPanel({ rows, canEdit }: { rows: AnnouncementRow[]; canEdit: boolean }) {
  const dialog = useDialog();
  const router = useRouter();
  const [d, setD] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (patch: Partial<Draft>) => setD((o) => ({ ...o, ...patch }));

  const reset = () => {
    setD(EMPTY);
    setEditing(null);
  };

  const call = async (init: RequestInit, done: string, query = "") => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/announcements${query}`, { ...init, headers: { "content-type": "application/json" } });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setMsg(res.ok ? { ok: true, text: done } : { ok: false, text: j.error ?? "Không lưu được." });
      if (res.ok) router.refresh();
      return res.ok;
    } catch {
      setMsg({ ok: false, text: "Không lưu được." });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const { publish, expires, ...rest } = d;
    if (!editing && !(await dialog.confirm({ title: "Gửi thông báo này?", message: AUDIENCE_LABEL[d.audience], confirmText: "Gửi" }))) return;
    const body = JSON.stringify({ ...rest, id: editing ?? undefined, publish_at: vnLocalToIso(publish), expires_at: vnLocalToIso(expires) });
    if (await call({ method: "POST", body }, editing ? "Đã lưu thay đổi." : publish ? "Đã hẹn giờ gửi." : "Đã gửi thông báo.")) reset();
  };

  const edit = (r: AnnouncementRow) => {
    setEditing(r.id);
    setMsg(null);
    setD({
      kind: r.kind, title: r.title, body: r.body, title_en: r.title_en ?? "", body_en: r.body_en ?? "", link: r.link ?? "", audience: r.audience,
      target_provider: r.target_provider ?? EMPTY.target_provider, emails: r.target_emails.join(", "), publish: isoToVnLocal(r.publish_at), expires: isoToVnLocal(r.expires_at),
    });
    formRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const revoke = async (r: AnnouncementRow) => {
    if (!(await dialog.confirm({ title: "Thu hồi thông báo?", message: "Tin sẽ biến mất khỏi chuông của mọi người và không khôi phục được.", confirmText: "Thu hồi", tone: "danger" }))) return;
    if ((await call({ method: "DELETE" }, "Đã thu hồi thông báo.", `?id=${r.id}`)) && editing === r.id) reset();
  };

  return (
    <>
      {canEdit ? (
        <form ref={formRef} className={s.form} onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className={s.field}>
            <label htmlFor="an-kind">Loại tin</label>
            <select id="an-kind" className={s.plain} value={d.kind} onChange={(e) => set({ kind: e.target.value as AnnouncementKind })}>
              {ANNOUNCEMENT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </div>
          <div className={s.field}>
            <label htmlFor="an-title">Tiêu đề</label>
            <input id="an-title" className={s.plain} required maxLength={MAX_TITLE} value={d.title} onChange={(e) => set({ title: e.target.value })} />
          </div>
          <div className={s.field}>
            <label htmlFor="an-body">Nội dung</label>
            <textarea id="an-body" className={`${s.plain} ${s.area}`} required maxLength={MAX_BODY} value={d.body} onChange={(e) => set({ body: e.target.value })} data-i18n-skip />
          </div>
          <div className={s.field}>
            <label htmlFor="an-title-en">Tiêu đề tiếng Anh</label>
            <input id="an-title-en" className={s.plain} maxLength={MAX_TITLE} value={d.title_en} onChange={(e) => set({ title_en: e.target.value })} />
          </div>
          <div className={s.field}>
            <label htmlFor="an-body-en">Nội dung tiếng Anh</label>
            <textarea id="an-body-en" className={`${s.plain} ${s.area}`} maxLength={MAX_BODY} value={d.body_en} onChange={(e) => set({ body_en: e.target.value })} data-i18n-skip />
            <span className={s.hint}>Không bắt buộc. Để trống thì người dùng giao diện tiếng Anh thấy bản tiếng Việt.</span>
          </div>
          <div className={s.field}>
            <label htmlFor="an-link">Link của nút “Xem chi tiết”</label>
            <input id="an-link" className={s.plain} maxLength={500} placeholder="/publish" value={d.link} onChange={(e) => set({ link: e.target.value })} />
            <span className={s.hint}>Trang trong Cerno (bắt đầu bằng /) hoặc địa chỉ https://. Để trống thì không có nút.</span>
          </div>
          <div className={s.field}>
            <label htmlFor="an-audience">Người nhận</label>
            <select id="an-audience" className={s.plain} value={d.audience} onChange={(e) => set({ audience: e.target.value as Audience })}>
              {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
            </select>
            {d.audience === "free" || d.audience === "paid" ? <span className={s.hint}>Tính theo gói thật đã mua, không tính đợt dùng thử.</span> : null}
            {d.audience === "provider" ? (
              <select className={s.plain} aria-label="Nền tảng" value={d.target_provider} onChange={(e) => set({ target_provider: e.target.value })}>
                {VISIBLE_PLATFORMS.map((p) => <option key={p} value={PLATFORM_PROVIDER[p]}>{PLATFORM_NAME[p]}</option>)}
              </select>
            ) : null}
            {d.audience === "users" ? (
              <>
                <textarea className={`${s.plain} ${s.area}`} aria-label="Email người nhận" required value={d.emails} onChange={(e) => set({ emails: e.target.value })} placeholder="a@example.com, b@example.com" />
                <span className={s.hint}>{`Cách nhau bằng dấu phẩy, tối đa ${MAX_TARGET_USERS} email.`}</span>
              </>
            ) : null}
          </div>
          <div className={s.field}>
            <label htmlFor="an-publish">Giờ gửi (giờ Việt Nam)</label>
            <input id="an-publish" type="datetime-local" className={s.plain} value={d.publish} onChange={(e) => set({ publish: e.target.value })} />
            <span className={s.hint}>Để trống thì gửi ngay.</span>
          </div>
          <div className={s.field}>
            <label htmlFor="an-expires">Ngày hết hạn (giờ Việt Nam)</label>
            <input id="an-expires" type="datetime-local" className={s.plain} value={d.expires} onChange={(e) => set({ expires: e.target.value })} />
            <span className={s.hint}>{`Để trống thì tin hiện trong ${DEFAULT_DAYS} ngày. Người đăng ký mới cũng thấy tin còn hạn.`}</span>
          </div>
          <div className={s.btnRow}>
            <button type="submit" className={s.btn} disabled={busy}>{editing ? "Lưu thay đổi" : d.publish ? "Hẹn giờ gửi" : "Gửi thông báo"}</button>
            {editing ? <button type="button" className={`${s.btn} ${s.btnLine}`} disabled={busy} onClick={reset}>Bỏ sửa</button> : null}
          </div>
        </form>
      ) : <span className={s.hint}>Vai trò của bạn chỉ được xem.</span>}
      {msg ? <div role="status" className={`${s.msg} ${msg.ok ? s.msgOk : s.msgBad}`}>{msg.text}</div> : null}

      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead><tr><th>Tin</th><th>Người nhận</th><th>Trạng thái</th><th>Gửi lúc</th><th>Hết hạn</th><th className={s.num}>Nhận</th><th className={s.num}>Đã đọc</th><th className={s.num}>Đã bấm</th><th /></tr></thead>
          <tbody>
            {rows.length ? rows.map((r) => {
              const state = announcementState(r);
              return (
                <tr key={r.id}>
                  <td style={{ minWidth: 200 }}><b data-i18n-skip>{r.title}</b><div className={s.muted}>{KIND_LABEL[r.kind]}</div></td>
                  <td>{AUDIENCE_LABEL[r.audience]}<div className={s.muted} data-i18n-skip>{platformOf(r.target_provider) || r.target_emails.slice(0, 3).join(", ") + (r.target_emails.length > 3 ? ` +${r.target_emails.length - 3}` : "")}</div></td>
                  <td><span className={`${s.pill} ${PILL[state]}`}>{STATE_LABEL[state]}</span></td>
                  <td className={s.muted}>{fmtDateTime(r.publish_at)}</td>
                  <td className={s.muted}>{fmtDateTime(r.expires_at)}</td>
                  <td className={s.num}>{fmtNum(r.recipients)}</td>
                  <td className={s.num}>{`${fmtNum(r.reads)} (${pct(r.reads, r.recipients)}%)`}</td>
                  <td className={s.num}>{r.link ? fmtNum(r.clicks) : "—"}</td>
                  <td>
                    {canEdit && state !== "revoked" ? (
                      <div className={s.btnRow} style={{ flexWrap: "nowrap" }}>
                        <button type="button" className={`${s.btn} ${s.btnLine} ${s.btnSm}`} disabled={busy} onClick={() => edit(r)}>Sửa</button>
                        <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} disabled={busy} onClick={() => void revoke(r)}>Thu hồi</button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={9} className={s.empty}>Chưa có tin nào</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
