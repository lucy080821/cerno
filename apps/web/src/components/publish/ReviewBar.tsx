"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import type { ReviewInfo, ReviewState } from "@/lib/publish/review";
import { vnDay } from "@/lib/publish/types";
import { ApiError, api } from "./api";
import s from "./publish.module.css";

const LABEL: Record<Exclude<ReviewState, "revoked">, string> = {
  pending: "Đang chờ khách duyệt. Bài được giữ lại cho tới khi khách bấm Duyệt.",
  approved: "Khách đã duyệt bài này.",
  changes: "Khách yêu cầu sửa. Sửa xong hãy gửi duyệt lại.",
  stale: "Bài đã được sửa sau khi gửi khách, nên link cũ không còn dùng được. Hãy gửi duyệt lại.",
  expired: "Link duyệt đã hết hạn. Hãy gửi duyệt lại.",
};

/** Tình trạng lần gửi khách duyệt gần nhất: link để chép, góp ý của khách, nút thu hồi. */
export function ReviewBar({ review: r, onRevoked }: { review: ReviewInfo; onRevoked: () => void }) {
  const dialog = useDialog();
  const [copied, setCopied] = useState(false);
  if (r.state === "revoked") return null;
  const url = `${location.origin}/review/${r.id}`;
  const open = r.state === "pending";

  async function revoke() {
    if (!(await dialog.confirm({ title: "Thu hồi link duyệt?", message: "Khách sẽ không mở được link này nữa. Bài vẫn là bản nháp.", confirmText: "Thu hồi", tone: "danger" }))) return;
    try {
      await api.revokeReview(r.id);
      onRevoked();
    } catch (e) {
      void dialog.alert({ title: "Không thu hồi được link", message: e instanceof ApiError ? e.message : "Chưa gửi được, thử lại nhé." });
    }
  }

  return (
    <div className={`${s.notice} ${r.state === "approved" && !r.scheduleError ? s.ok : s.warn} ${s.review}`} role="status">
      <span>{LABEL[r.state]}</span>
      {r.scheduleError && <span>Chưa lên lịch được: <b>{r.scheduleError}</b></span>}
      {r.comment && <q data-i18n-skip>{r.comment}</q>}
      {open && (
        <span className={s.reviewLink}>
          <input className={s.input} readOnly value={url} aria-label="Link gửi khách" onFocus={(e) => e.target.select()} />
          <button type="button" className={s.btn} onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true), () => undefined)}>{copied ? "Đã chép" : "Chép link"}</button>
          <button type="button" className={`${s.link} ${s.danger}`} onClick={() => void revoke()}>Thu hồi</button>
          <span className={`${s.small} ${s.muted}`}>{`Hết hạn ngày ${vnDay(r.expiresAt).split("-").reverse().join("/")}`}</span>
        </span>
      )}
    </div>
  );
}
