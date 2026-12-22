"use client";

import { Spinner } from "@/components/Spinner";
import { CuIcon } from "@/components/chat-ui/Icons";
import type { ChatSummary } from "@/lib/ai-chat/client";
import styles from "./ai.module.css";

interface Props {
  chats: ChatSummary[] | null;
  activeId: string | null;
  /** Tải lịch sử hoặc nguồn bị lỗi/quá hạn: hiện thông báo kèm nút thử lại. */
  loadFailed: boolean;
  /** Danh sách đang mở (thả xuống từ nút ☰ ở đầu khung chat). */
  open?: boolean;
  /** Cột cố định bên trái trang /ai (màn rộng) thay vì danh sách thả xuống. */
  column?: boolean;
  onNew(): void;
  onOpen(id: string): void;
  onRename(c: ChatSummary): void;
  onRemove(c: ChatSummary): void;
  onRetry(): void;
  onClose?(): void;
}

/** Danh sách các cuộc trò chuyện: thả xuống từ đầu khung chat, hoặc cột cố định ở trang /ai; cuộc đang mở được tô nổi. */
export function HistoryPanel({ chats, activeId, loadFailed, open, column, onNew, onOpen, onRename, onRemove, onRetry, onClose }: Props) {
  if (!column && !open) return null;
  return (
    <>
      {!column && <div className={styles.backdrop} onClick={onClose} />}
      <aside className={column ? styles.histCol : styles.history} aria-label="Lịch sử trò chuyện">
        {column && <div className={styles.histHead}>Lịch sử trò chuyện</div>}
        <button type="button" className={styles.newBtn} onClick={onNew}><CuIcon name="plus" size={14} /> Cuộc trò chuyện mới</button>
        <div className={styles.histList}>
          {loadFailed && (
            <div className={styles.histNote} role="alert">
              Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại.{" "}
              <button type="button" className={styles.retryBtn} onClick={onRetry}>Thử lại</button>
            </div>
          )}
          {chats === null ? (
            <div className={styles.histNote}><Spinner size={18} label="Đang tải…" /></div>
          ) : chats.length === 0 && !loadFailed ? (
            <div className={styles.histNote}>Chưa có cuộc trò chuyện nào. Câu hỏi của bạn sẽ được lưu ở đây để xem lại.</div>
          ) : (
            chats.map((c) => (
              <div key={c.id} className={`${styles.histItem} ${c.id === activeId ? styles.histActive : ""}`}>
                <button type="button" className={styles.histMain} onClick={() => onOpen(c.id)} title={c.title} data-i18n-skip>{c.title}</button>
                <span className={styles.histActions}>
                  <button type="button" aria-label="Đổi tên" title="Đổi tên" onClick={() => onRename(c)}><CuIcon name="edit" size={13} /></button>
                  <button type="button" aria-label="Xóa" title="Xóa" onClick={() => onRemove(c)}><CuIcon name="trash" size={13} /></button>
                </span>
              </div>
            ))
          )}
        </div>
      </aside>
    </>
  );
}
