"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import s from "./telegram-guide.module.css";

const STEPS: Array<{ title: string; body: string }> = [
  { title: "Bấm “Kết nối Telegram”", body: "Cerno mở Telegram (ứng dụng hoặc bản web) tới bot của Cerno. Cần đăng nhập Telegram trên thiết bị đó." },
  { title: "Nhấn Start (Bắt đầu) trong Telegram", body: "Bot trả lời “Đã kết nối”. Mã nối chỉ dùng được cho tài khoản Cerno của bạn và hết hạn sau 15 phút." },
  { title: "Quay lại Cerno", body: "Trạng thái tự chuyển sang “Telegram của bạn đã kết nối” sau vài giây, không cần tải lại trang." },
  { title: "Tick ô Telegram rồi lưu", body: "Từ lần gửi tiếp theo, báo cáo hoặc cảnh báo này sẽ đến cả Telegram lẫn email." },
];

const NOTES = [
  "Email luôn được gửi, Telegram chỉ là kênh thêm.",
  "Người nhận khác chỉ nhận qua Telegram khi họ tự kết nối bằng đúng email nhận thông báo.",
  "Gõ /stop với bot hoặc bấm “Ngắt kết nối” để ngừng nhận tin qua Telegram.",
  "Tin nhắn Telegram luôn bằng tiếng Việt.",
];

/** Cửa sổ nhỏ hướng dẫn nối Telegram. `onConnect` có thì hiện nút kết nối ngay (khi chưa nối và Telegram dùng được). */
export function TelegramGuide({ onClose, onConnect }: { onClose(): void; onConnect?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    // Bắt ở pha capture để Esc chỉ đóng cửa sổ nhỏ này, không đóng luôn hộp thoại Thông báo bên dưới.
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className={s.back} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} className={s.box} role="dialog" aria-modal="true" aria-label="Hướng dẫn kết nối Telegram">
        <div className={s.head}>
          <span className={s.badge} aria-hidden>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" /></svg>
          </span>
          <h3 className={s.title}>Hướng dẫn kết nối Telegram</h3>
          <button type="button" className={s.close} onClick={onClose} aria-label="Đóng">×</button>
        </div>
        <p className={s.lead}>Chỉ cần làm một lần, mất khoảng một phút. Gói Miễn phí dùng Telegram cho 1 báo cáo và 1 cảnh báo, gói Trả phí nhiều hơn.</p>
        <ol className={s.steps}>
          {STEPS.map((x) => (
            <li key={x.title}>
              <b>{x.title}</b>
              <span>{x.body}</span>
            </li>
          ))}
        </ol>
        <div className={s.notes}>
          <ul>
            {NOTES.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
        <div className={s.actions}>
          {onConnect && <button type="button" className={s.primary} onClick={onConnect}>Kết nối Telegram</button>}
          <button type="button" className={s.ghost} onClick={onClose}>Đã hiểu</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
