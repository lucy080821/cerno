"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import type { ReviewInfo, ReviewState } from "@/lib/publish/review";
import { vnDay } from "@/lib/publish/types";
import { ApiError, api } from "./api";
import s from "./publish.module.css";

const LABEL: Record<Exclude<ReviewState, "revoked">, string> = {
  pending: "Đang chờ khách duyệt. Bài được giữ lại cho tới khi khách bấm Duyệt.",
  approved: "Khách đã duyệt bài này.",
  changes: "Khách yêu cầu sửa. Sửa xong hãy bật lại để gửi link mới.",
  stale: "Bài đã được sửa nên link cũ không còn dùng được. Hãy bật lại để tạo link mới.",
  expired: "Link xem trước đã hết hạn. Hãy bật lại để tạo link mới.",
};

/** Công tắc "Chia sẻ xem trước": bật = tạo link cho khách duyệt, tắt = thu hồi. Kèm link để chép và góp ý của khách. */
export function ReviewBar({ review: r, creating, busy, blocked, onShare, onRevoked }: { review: ReviewInfo | null; creating: boolean; busy: boolean; blocked: boolean; onShare: () => void; onRevoked: () => void }) {
  const dialog = useDialog();
  const [copied, setCopied] = useState("");
  const open = r?.state === "pending";
  const url = open ? `${location.origin}/review/${r.id}` : "";

  async function revoke(id: string) {
    if (!(await dialog.confirm({ title: "Tắt chia sẻ xem trước?", message: "Khách sẽ không mở được link này nữa. Bài vẫn là bản nháp.", confirmText: "Tắt chia sẻ", tone: "danger" }))) return;
    try {
      await api.revokeReview(id);
      onRevoked();
    } catch (e) {
      void dialog.alert({ title: "Không thu hồi được link", message: e instanceof ApiError ? e.message : "Chưa gửi được, thử lại nhé." });
    }
  }

  return (
    <div className={s.review}>
      <div className={s.reviewLink}>
        <label className={s.switch}>
          <input type="checkbox" role="switch" checked={open || creating} disabled={busy || (!open && blocked)} onChange={() => (open ? void revoke(r.id) : onShare())} />
          <span className={s.track} aria-hidden />
          <span>Chia sẻ xem trước</span>
        </label>
        {creating ? (
          <span className={`${s.small} ${s.muted}`}><Spinner size={12} inline />Đang tạo link…</span>
        ) : open ? (
          <>
            <input className={s.input} readOnly value={url} aria-label="Link gửi khách" onFocus={(e) => e.target.select()} />
            <button type="button" className={s.btn} onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(url), () => undefined)}>{copied === url ? "Đã chép" : "Chép link"}</button>
            <span className={`${s.small} ${s.muted}`}>{`Hết hạn ngày ${vnDay(r.expiresAt).split("-").reverse().join("/")}`}</span>
          </>
        ) : (!r || r.state === "revoked") && (
          <span className={`${s.small} ${s.muted}`}>Tạo link để khách xem trước và bấm duyệt, không cần tài khoản</span>
        )}
      </div>
      {r && r.state !== "revoked" && !creating && (
        <div className={open ? `${s.small} ${s.muted}` : `${s.notice} ${r.state === "approved" && !r.scheduleError ? s.ok : s.warn} ${s.reviewNote}`} role="status">
          <span>{LABEL[r.state]}</span>
          {r.scheduleError && <span>Chưa lên lịch được: <b>{r.scheduleError}</b></span>}
          {r.comment && <q data-i18n-skip>{r.comment}</q>}
        </div>
      )}
    </div>
  );
}
