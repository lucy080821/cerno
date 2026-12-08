"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { useVoiceInput, type VoiceError } from "@/lib/ai-chat/voice";
import { useLang } from "@/lib/i18n/store";
import { CuIcon } from "./Icons";
import s from "./chat-ui.module.css";

/** Chiều cao tối đa của ô nhập khi gõ nhiều dòng (px); quá thì cuộn trong ô. */
const MAX_INPUT_PX = 160;

interface Props {
  value: string;
  onChange(v: string): void;
  onSend(): void;
  onStop(): void;
  busy: boolean;
  placeholder: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  tone?: "dark" | "light";
  /** Nút bên trái thanh công cụ (vd chọn nguồn dữ liệu). */
  tools?: ReactNode;
  /** Các hành động nhanh (⚡): bấm một dòng thì gửi luôn. Bỏ trống = ẩn nút. */
  quick?: readonly string[];
  onQuick?(q: string): void;
  maxLength?: number;
}

export const VOICE_MESSAGES: Record<VoiceError, { title: string; message: string }> = {
  denied: { title: "Chưa cho phép micro", message: "Trình duyệt đang chặn micro. Hãy bấm biểu tượng ổ khóa cạnh địa chỉ trang, cho phép micro cho trang này rồi thử lại." },
  "no-mic": { title: "Không tìm thấy micro", message: "Không phát hiện micro nào trên thiết bị này. Hãy cắm micro hoặc kiểm tra cài đặt âm thanh rồi thử lại." },
  network: { title: "Không nhận dạng được giọng nói", message: "Dịch vụ nhận dạng giọng nói của trình duyệt cần kết nối mạng. Hãy kiểm tra mạng rồi thử lại." },
  unsupported: { title: "Trình duyệt chưa hỗ trợ", message: "Trình duyệt này chưa hỗ trợ nhập bằng giọng nói. Hãy dùng Chrome, Edge hoặc Safari." },
  other: { title: "Không nhận dạng được giọng nói", message: "Đã có lỗi khi nghe, hãy thử lại." },
};

/**
 * Ô nhập chung của mọi khung chat AI: chữ ở trên (tự cao dần), thanh công cụ ở dưới (nút do nơi dùng cắm vào, ⚡ hành động nhanh,
 * 🌐 ngôn ngữ trả lời + nhận dạng giọng nói, micro) và nút Gửi/Dừng. Enter gửi, Shift+Enter xuống dòng.
 */
export function ChatComposer({ value, onChange, onSend, onStop, busy, placeholder, textareaRef, tone = "dark", tools, quick, onQuick, maxLength = 2000 }: Props) {
  const dialog = useDialog();
  const lang = useLang((st) => st.lang);
  const setLang = useLang((st) => st.setLang);
  const [quickOpen, setQuickOpen] = useState(false);

  const voice = useVoiceInput({
    lang,
    getValue: () => value,
    onText: (v) => onChange(v.slice(0, maxLength)),
    onError: (kind) => void dialog.alert({ ...VOICE_MESSAGES[kind], tone: kind === "denied" || kind === "no-mic" ? "danger" : undefined }),
  });

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_PX)}px`;
  }, [value, textareaRef]);

  // Gửi hoặc đang chờ AI trả lời thì tắt micro.
  const { stop: stopVoice } = voice;
  useEffect(() => {
    if (busy) stopVoice();
  }, [busy, stopVoice]);

  const send = () => {
    stopVoice();
    onSend();
  };

  return (
    <div className={`${s.cu} ${s.composer}`} data-tone={tone} data-listening={voice.listening ? "1" : "0"}>
      {quickOpen && quick && onQuick && (
        <>
          <div className={s.popBackdrop} onClick={() => setQuickOpen(false)} />
          <div className={s.pop} role="menu">
            {quick.map((q) => (
              <button key={q} type="button" role="menuitem" className={s.popItem} onClick={() => { setQuickOpen(false); onQuick(q); }}>{q}</button>
            ))}
          </div>
        </>
      )}
      <textarea
        ref={textareaRef}
        className={s.input}
        rows={1}
        value={value}
        maxLength={maxLength}
        placeholder={voice.listening ? "Đang nghe… hãy nói điều bạn muốn hỏi" : placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className={s.bar}>
        <div className={s.tools}>
          {tools}
          {quick && onQuick && quick.length > 0 && (
            <button type="button" className={s.ico} title="Câu hỏi gợi ý" aria-label="Câu hỏi gợi ý" aria-expanded={quickOpen} onClick={() => setQuickOpen((o) => !o)}>
              <CuIcon name="bolt" size={15} />
            </button>
          )}
          <button
            type="button"
            className={`${s.ico} ${s.langTag}`}
            title={lang === "vi" ? "AI đang trả lời bằng tiếng Việt, bấm để chuyển sang tiếng Anh" : "AI is answering in English, click to switch to Vietnamese"}
            aria-label="Ngôn ngữ"
            onClick={() => setLang(lang === "vi" ? "en" : "vi")}
            data-i18n-skip
          >
            <CuIcon name="globe" size={14} />{lang === "vi" ? "VI" : "EN"}
          </button>
          {voice.listening && <span className={s.listenHint}>Đang nghe…</span>}
        </div>
        {voice.supported && (
          <button
            type="button"
            className={`${s.ico} ${s.mic}`}
            data-on={voice.listening ? "1" : "0"}
            aria-pressed={voice.listening}
            title={voice.listening ? "Bấm để dừng nghe" : "Nói để nhập câu hỏi"}
            aria-label={voice.listening ? "Dừng nghe" : "Nhập bằng giọng nói"}
            disabled={busy}
            onClick={voice.toggle}
          >
            {voice.listening ? <span className={s.eq} aria-hidden><i /><i /><i /><i /><i /></span> : <CuIcon name="wave" size={16} />}
          </button>
        )}
        {busy ? (
          <button type="button" className={s.send} data-stop="1" onClick={onStop} title="Dừng" aria-label="Dừng"><CuIcon name="stop" size={14} /></button>
        ) : (
          <button type="button" className={s.send} onClick={send} disabled={!value.trim()} title="Gửi" aria-label="Gửi"><CuIcon name="arrowUp" size={17} /></button>
        )}
      </div>
    </div>
  );
}
