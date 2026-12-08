"use client";

import { useEffect, type RefObject } from "react";
import type { SourceOption } from "@/lib/ai-chat/client";
import { aiCopy } from "@/lib/verticals/ai";
import type { VerticalId } from "@/lib/verticals/registry";
import { SourcePicker } from "./SourcePicker";
import styles from "./ai.module.css";

interface Props {
  value: string;
  onChange(v: string): void;
  onSend(): void;
  onStop(): void;
  busy: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  sources: SourceOption[] | null;
  selected: string[];
  onPickSource(id: string): void;
  vertical?: VerticalId | null;
  /** Ẩn bộ chọn nguồn dữ liệu (subdomain Đăng bài: AI đọc thư viện video, không cần nguồn). */
  hideSources?: boolean;
}

/** Chiều cao tối đa của ô nhập khi gõ nhiều dòng (px); quá thì cuộn trong ô. */
const MAX_INPUT_PX = 160;

/**
 * Ô nhập dạng thẻ, thấp gọn: chữ ở trên (một dòng, tự cao dần khi gõ nhiều dòng), thanh công cụ (chọn nguồn + Gửi/Dừng) ở dưới.
 * Enter gửi, Shift+Enter xuống dòng.
 */
export function Composer({ value, onChange, onSend, onStop, busy, textareaRef, sources, selected, onPickSource, vertical = null, hideSources = false }: Props) {
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_PX)}px`;
  }, [value, textareaRef]);

  return (
    <div className={styles.composer}>
      <div className={styles.composerCard}>
        <textarea
          ref={textareaRef}
          className={styles.input}
          rows={1}
          value={value}
          maxLength={2000}
          placeholder={aiCopy(vertical).placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend();
            }
          }}
        />
        <div className={styles.toolbar}>
          {hideSources ? <span /> : <SourcePicker sources={sources} selected={selected} onPick={onPickSource} />}
          {busy ? (
            <button type="button" className={`${styles.sendBtn} ${styles.stopBtn}`} onClick={onStop}>Dừng</button>
          ) : (
            <button type="button" className={styles.sendBtn} onClick={onSend} disabled={!value.trim()}>Gửi</button>
          )}
        </div>
      </div>
      <div className={styles.fine}>Enter để gửi, Shift+Enter để xuống dòng. Số liệu do AI tra từ dữ liệu của bạn, hãy đối chiếu trước khi ra quyết định lớn.</div>
    </div>
  );
}
