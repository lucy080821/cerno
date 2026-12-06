"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FEEDBACK_KINDS, FEEDBACK_LABEL, MAX_FEEDBACK_CHARS, type FeedbackKind } from "@/lib/feedback/feedback";
import styles from "./feedback.module.css";

const PLACEHOLDER: Record<FeedbackKind, string> = {
  idea: "Bạn muốn Cerno có thêm gì, hoặc làm khác đi ở đâu?",
  bug: "Bạn đang làm gì thì gặp lỗi? Màn hình hiện gì?",
  praise: "Điều gì ở Cerno giúp ích cho bạn nhất?",
  other: "Bạn muốn nói gì với Cerno?",
};

const RATING_TEXT = ["", "Chưa giúp được gì", "Hơi ít", "Tạm được", "Hữu ích", "Rất hữu ích"];

type State = "idle" | "sending" | "done";

/** Nút "Góp ý" ở thanh trên cùng: mở hộp thoại để người dùng gửi ý kiến thẳng cho Cerno (lưu bảng `feedback` + thư báo). */
export function FeedbackButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className ?? styles.trigger} onClick={() => setOpen(true)} title="Gửi góp ý cho Cerno">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M8 9h8M8 13h5" />
        </svg>
        <span>Góp ý</span>
      </button>
      {open && <FeedbackDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState(true);
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async () => {
    if (!message.trim() || state === "sending") return;
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, rating, message: message.trim(), contact, page: window.location.pathname }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Chưa gửi được góp ý, bạn thử lại sau ít phút nhé.");
      }
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa gửi được góp ý, bạn thử lại sau ít phút nhé.");
      setState("idle");
    }
  };

  return createPortal(
    <div className={styles.back} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.box} role="dialog" aria-modal="true" aria-labelledby="fb-title">
        <button type="button" className={styles.close} onClick={onClose} aria-label="Đóng">×</button>
        {state === "done" ? (
          <div className={styles.thanks}>
            <div className={styles.thanksIcon} aria-hidden>✓</div>
            <h2 id="fb-title">Cảm ơn bạn đã góp ý!</h2>
            <p>{contact ? "Cerno đọc từng góp ý và có thể trả lời bạn qua email." : "Cerno đọc từng góp ý để làm sản phẩm tốt hơn."}</p>
            <button type="button" className={styles.primary} onClick={onClose}>Đóng</button>
          </div>
        ) : (
          <>
            <h2 id="fb-title">Góp ý cho Cerno</h2>
            <p className={styles.lead}>Cerno đang thử nghiệm. Mọi ý kiến, kể cả chê, đều giúp Cerno tốt hơn cho chính bạn.</p>

            <div className={styles.label}>Bạn muốn gửi gì?</div>
            <div className={styles.chips} role="radiogroup" aria-label="Loại góp ý">
              {FEEDBACK_KINDS.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} className={`${styles.chip} ${kind === k ? styles.chipOn : ""}`} onClick={() => setKind(k)}>
                  {FEEDBACK_LABEL[k]}
                </button>
              ))}
            </div>

            <div className={styles.label}>Cerno hữu ích với bạn tới đâu? <span className={styles.opt}>(không bắt buộc)</span></div>
            <div className={styles.stars} role="radiogroup" aria-label="Mức hữu ích">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} / 5`} className={`${styles.star} ${rating !== null && n <= rating ? styles.starOn : ""}`} onClick={() => setRating(rating === n ? null : n)}>
                  ★
                </button>
              ))}
              <span className={styles.starText}>{rating ? RATING_TEXT[rating] : ""}</span>
            </div>

            <label className={styles.label} htmlFor="fb-msg">Nội dung</label>
            <textarea
              id="fb-msg"
              ref={textRef}
              className={styles.text}
              rows={5}
              maxLength={MAX_FEEDBACK_CHARS}
              placeholder={PLACEHOLDER[kind]}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
              }}
            />

            <label className={styles.check}>
              <input type="checkbox" checked={contact} onChange={(e) => setContact(e.target.checked)} />
              <span>Cho phép Cerno trả lời qua email đăng nhập của tôi</span>
            </label>

            {error && <p className={styles.error} role="alert">{error}</p>}

            <div className={styles.actions}>
              <button type="button" className={styles.ghost} onClick={onClose}>Để sau</button>
              <button type="button" className={styles.primary} onClick={() => void send()} disabled={!message.trim() || state === "sending"}>
                {state === "sending" ? "Đang gửi…" : "Gửi góp ý"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
