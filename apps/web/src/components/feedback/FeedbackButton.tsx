"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FEEDBACK_KINDS, FEEDBACK_LABEL, MAX_FEEDBACK_CHARS, MAX_FEEDBACK_IMAGES, MAX_FEEDBACK_IMAGE_BYTES, type FeedbackKind } from "@/lib/feedback/feedback";
import styles from "./feedback.module.css";

const PLACEHOLDER: Record<FeedbackKind, string> = {
  idea: "Bạn muốn Cerno có thêm gì, hoặc làm khác đi ở đâu?",
  bug: "Bạn đang làm gì thì gặp lỗi? Màn hình hiện gì?",
  praise: "Điều gì ở Cerno giúp ích cho bạn nhất?",
  other: "Bạn muốn nói gì với Cerno?",
};

const RATING_TEXT = ["", "Chưa giúp được gì", "Hơi ít", "Tạm được", "Hữu ích", "Rất hữu ích"];

/** Thu nhỏ về JPEG vừa khung 1080p ngay tại máy (bỏ luôn EXIF/GPS). */
async function toJpeg(file: File): Promise<Blob> {
  const [{ canvasJpeg, loadBitmap, renderEdit }, { emptyEdit }] = await Promise.all([import("@/lib/publish/image-render"), import("@/lib/publish/image-edit")]);
  const b = await loadBitmap(file);
  return canvasJpeg(renderEdit(b.img, b.w, b.h, emptyEdit()), MAX_FEEDBACK_IMAGE_BYTES);
}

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
  const [images, setImages] = useState<{ blob: Blob; url: string }[]>([]);
  const [reading, setReading] = useState(false);
  const [imagesLost, setImagesLost] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const addImages = async (files: File[]) => {
    if (!files.length || reading || state === "sending") return;
    const room = MAX_FEEDBACK_IMAGES - images.length;
    setError(files.length > room ? "Tối đa 10 ảnh cho mỗi góp ý." : null);
    setReading(true);
    for (const file of files.slice(0, room)) {
      try {
        const blob = await toJpeg(file);
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setImages((v) => [...v, { blob, url }]);
      } catch {
        setError("Không đọc được ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP.");
      }
    }
    setReading(false);
  };

  useEffect(() => {
    textRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async () => {
    if (!message.trim() || reading || state === "sending") return;
    setState("sending");
    setError(null);
    try {
      const form = new FormData();
      form.set("data", JSON.stringify({ kind, rating, message: message.trim(), contact, page: window.location.pathname }));
      for (const i of images) form.append("image", i.blob, "image.jpg");
      const res = await fetch("/api/feedback", { method: "POST", body: form });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Chưa gửi được góp ý, bạn thử lại sau ít phút nhé.");
      }
      setImagesLost(!!((await res.json().catch(() => null)) as { imagesLost?: boolean } | null)?.imagesLost);
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa gửi được góp ý, bạn thử lại sau ít phút nhé.");
      setState("idle");
    }
  };

  return createPortal(
    <div className={styles.back} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={styles.box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fb-title"
        onPaste={(e) => {
          const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
          if (!files.length || state === "done") return;
          e.preventDefault();
          void addImages(files);
        }}
      >
        <button type="button" className={styles.close} onClick={onClose} aria-label="Đóng">×</button>
        {state === "done" ? (
          <div className={styles.thanks}>
            <div className={styles.thanksIcon} aria-hidden>✓</div>
            <h2 id="fb-title">Cảm ơn bạn đã góp ý!</h2>
            <p>{contact ? "Cerno đọc từng góp ý và có thể trả lời bạn qua email." : "Cerno đọc từng góp ý để làm sản phẩm tốt hơn."}</p>
            {imagesLost && <p role="alert">Phần chữ đã tới nơi nhưng ảnh chưa gửi được. Bạn có thể gửi ảnh tới support@cerno.cloud.</p>}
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

            <div className={styles.label}>
              Ảnh chụp màn hình <span className={styles.opt}>(không bắt buộc)</span>
            </div>
            <div className={styles.shots}>
              {images.map((im, i) => (
                <div key={im.url} className={styles.shot}>
                  <img src={im.url} alt={`Ảnh ${i + 1}`} />
                  <button type="button" onClick={() => setImages((v) => v.filter((x) => x !== im))} disabled={state === "sending"} aria-label={`Bỏ ảnh ${i + 1}`}>×</button>
                </div>
              ))}
              {images.length < MAX_FEEDBACK_IMAGES && (
                <button type="button" className={styles.addShot} onClick={() => fileRef.current?.click()} disabled={reading || state === "sending"}>
                  {reading ? "Đang đọc ảnh…" : "＋ Thêm ảnh"}
                </button>
              )}
              <span className={styles.opt}>{`${images.length}/${MAX_FEEDBACK_IMAGES}`}</span>
            </div>
            <p className={styles.hint}>Chụp màn hình rồi dán thẳng vào đây (Ctrl+V), hoặc chọn từ máy. Nhớ che thông tin riêng tư.</p>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void addImages([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />

            <label className={styles.check}>
              <input type="checkbox" checked={contact} onChange={(e) => setContact(e.target.checked)} />
              <span>Cho phép Cerno trả lời qua email đăng nhập của tôi</span>
            </label>

            {error && <p className={styles.error} role="alert">{error}</p>}

            <div className={styles.actions}>
              <button type="button" className={styles.ghost} onClick={onClose}>Để sau</button>
              <button type="button" className={styles.primary} onClick={() => void send()} disabled={!message.trim() || reading || state === "sending"}>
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
