"use client";

import { useState } from "react";
import { PlatformIcon } from "@/components/publish/PlatformIcon";
import { MAX_REVIEW_COMMENT } from "@/lib/publish/review";
import { isoToVnLocal } from "@/lib/publish/types";
import type { PublicReview } from "@/lib/server/publish/reviews";
import s from "./review.module.css";

const when = (iso: string) => {
  const [d, t] = isoToVnLocal(iso).split("T");
  return `${t} · ${d!.split("-").reverse().join("/")}`;
};

/** Trang khách duyệt: xem đúng những gì sẽ đăng rồi bấm Duyệt hoặc Yêu cầu sửa. Không cần tài khoản. */
export function ReviewView({ id, review: r }: { id: string; review: PublicReview }) {
  const [state, setState] = useState(r.state);
  const [comment, setComment] = useState(r.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function send(decision: "approve" | "changes") {
    if (decision === "changes" && !comment.trim()) return setErr("Hãy ghi điều cần sửa.");
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/review/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision, comment, hash: r.hash }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) setState(j.state);
      else setErr(j.error ?? "Chưa gửi được, thử lại nhé.");
    } catch {
      setErr("Chưa gửi được, thử lại nhé.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={s.head}>
        <h1>Duyệt bài đăng</h1>
        <p><strong data-i18n-skip>{r.workspace}</strong> <span>gửi bạn xem trước. Bài chỉ được đăng sau khi bạn duyệt.</span></p>
      </div>
      <div className={s.cols}>
        <section className={s.media}>
          {r.media.map((m) => (
            <figure key={m.url}>
              {r.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.url} alt="Ảnh sẽ đăng" />
              ) : (
                <video src={m.url} poster={r.poster ?? undefined} controls playsInline preload="metadata" />
              )}
              {r.media.length > 1 && <figcaption>{m.subtitled ? "Bản có phụ đề" : "Bản gốc"}</figcaption>}
            </figure>
          ))}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {r.extra.map((u) => <img key={u} src={u} alt="Ảnh sẽ đăng" />)}
        </section>
        <section className={s.side}>
          {r.posts.map((p) => (
            <article key={p.id} className={s.post}>
              <div className={s.postHead}>
                <PlatformIcon platform={p.platform} size={20} />
                <strong>{p.label}</strong>
                {p.story && <span className={s.tag}>Story</span>}
                {p.account && <span className={s.account} data-i18n-skip>{p.account}</span>}
                <time dateTime={p.at} title="Giờ Việt Nam">{when(p.at)}</time>
              </div>
              {p.title && <h2 data-i18n-skip>{p.title}</h2>}
              {p.text && <p className={s.text} data-i18n-skip>{p.text}</p>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.cover && <figure className={s.cover}><img src={p.cover} alt="Ảnh bìa" /><figcaption>Ảnh bìa</figcaption></figure>}
            </article>
          ))}
          {state === "pending" ? (
            <div className={s.decide}>
              <label htmlFor="cmt">Góp ý (bắt buộc nếu cần sửa)</label>
              <textarea id="cmt" rows={3} maxLength={MAX_REVIEW_COMMENT} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Ví dụ: đổi giá trong caption thành 99k" />
              {err && <p className={s.err} role="alert">{err}</p>}
              <div className={s.btns}>
                <button type="button" className={s.ghost} disabled={busy} onClick={() => void send("changes")}>Yêu cầu sửa</button>
                <button type="button" className={s.ok} disabled={busy} onClick={() => void send("approve")}>{busy ? "Đang gửi…" : "Duyệt bài này"}</button>
              </div>
            </div>
          ) : (
            <div className={s.result} data-ok={state === "approved"} role="status">
              <strong>{state === "approved" ? "Đã duyệt, cảm ơn bạn" : "Đã gửi yêu cầu sửa"}</strong>
              <span>{state === "approved" ? "Người gửi đã nhận được và sẽ đăng bài theo lịch của họ." : "Bài được giữ lại. Bạn sẽ nhận link mới sau khi sửa xong."}</span>
              {comment.trim() && <p data-i18n-skip>{comment}</p>}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
