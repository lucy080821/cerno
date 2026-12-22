"use client";

import type { RefObject } from "react";
import type { SourceOption } from "@/lib/ai-chat/client";
import { aiCopy } from "@/lib/verticals/ai";
import type { VerticalId } from "@/lib/verticals/registry";
import { ChatComposer } from "@/components/chat-ui/ChatComposer";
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
  /** Câu hỏi nhanh (nút ⚡): bấm một câu thì hỏi luôn. */
  quick?: readonly string[];
  onQuick?(q: string): void;
}

/** Ô nhập của trang Hỏi AI và khung chat bên phải: dùng `ChatComposer` chung, cắm thêm bộ chọn nguồn dữ liệu (@). */
export function Composer({ value, onChange, onSend, onStop, busy, textareaRef, sources, selected, onPickSource, vertical = null, hideSources = false, quick, onQuick }: Props) {
  return (
    <div className={styles.composer}>
      <ChatComposer
        tone="light"
        value={value}
        onChange={onChange}
        onSend={onSend}
        onStop={onStop}
        busy={busy}
        textareaRef={textareaRef}
        placeholder={aiCopy(vertical).placeholder}
        tools={hideSources ? null : <SourcePicker sources={sources} selected={selected} onPick={onPickSource} />}
        quick={quick}
        onQuick={onQuick}
      />
      <div className={styles.fine}>Số liệu do AI tra từ dữ liệu của bạn, hãy đối chiếu trước khi ra quyết định lớn.</div>
    </div>
  );
}
