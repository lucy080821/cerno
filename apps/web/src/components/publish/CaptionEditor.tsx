"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { VOICE_MESSAGES } from "@/components/chat-ui/ChatComposer";
import { CuIcon } from "@/components/chat-ui/Icons";
import chat from "@/components/chat-ui/chat-ui.module.css";
import { useVoiceInput } from "@/lib/ai-chat/voice";
import { useLang } from "@/lib/i18n/store";
import s from "./caption-editor.module.css";

/** Cắt chữ thành các đoạn thường và hashtag (#abc, có dấu tiếng Việt). Hashtag phải đứng đầu chữ hoặc sau khoảng trắng/dấu câu. */
export function splitHashtags(text: string): { text: string; tag: boolean }[] {
  const out: { text: string; tag: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_#])#[\p{L}\p{N}_]+/gu)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), tag: false });
    out.push({ text: m[0], tag: true });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), tag: false });
  return out;
}

interface Props {
  id: string;
  value: string;
  onChange(v: string): void;
  maxLength: number;
  /** Độ dài chữ THỰC SỰ gửi đi (caption + hashtag ghép vào cuối); mặc định = độ dài ô. */
  used?: number;
  placeholder?: string;
  /** Nút phụ ở thanh dưới (bên trái). */
  tools?: ReactNode;
}

const MIN_PX = 260;
const MAX_PX = 560;

/**
 * Ô soạn caption/mô tả: giao diện giống ô nhập của chat AI (thanh dưới có micro nhập giọng nói), hashtag tô xanh,
 * rộng và cao cỡ ô mô tả của YouTube. Xuống dòng và dòng trống được giữ nguyên khi đăng (xem `composeCaption`).
 * Kỹ thuật: lớp chữ phía sau vẽ cùng nội dung có tô màu, textarea phía trên để chữ trong suốt chỉ giữ con trỏ.
 */
export function CaptionEditor({ id, value, onChange, maxLength, used, placeholder, tools }: Props) {
  const dialog = useDialog();
  const lang = useLang((st) => st.lang);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);

  const voice = useVoiceInput({
    lang,
    getValue: () => value,
    onText: (v) => onChange(v.slice(0, maxLength)),
    onError: (kind) => void dialog.alert({ ...VOICE_MESSAGES[kind], tone: kind === "denied" || kind === "no-mic" ? "danger" : undefined }),
  });

  // Tự cao theo nội dung trong khoảng [MIN_PX, MAX_PX]; quá thì cuộn và lớp chữ cuộn theo.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(MAX_PX, Math.max(MIN_PX, el.scrollHeight))}px`;
    if (mirrorRef.current) mirrorRef.current.scrollTop = el.scrollTop;
  }, [value]);

  const { stop: stopVoice } = voice;
  useEffect(() => stopVoice, [stopVoice]);

  const parts = splitHashtags(value);
  const total = Math.max(used ?? 0, value.length);
  const over = total > maxLength;

  return (
    <div className={`${chat.cu} ${chat.composer} ${s.box}`} data-tone="light" data-listening={voice.listening ? "1" : "0"}>
      <div className={s.stack}>
        {/* Ký tự cuối "\n" giữ chiều cao lớp chữ bằng textarea khi dòng cuối trống. */}
        <div ref={mirrorRef} className={s.mirror} aria-hidden data-i18n-skip>
          {parts.map((p, i) => (p.tag ? <span key={i} className={s.tag}>{p.text}</span> : <span key={i}>{p.text}</span>))}
          {"\n"}
        </div>
        <textarea
          ref={areaRef}
          id={id}
          className={s.area}
          value={value}
          maxLength={maxLength}
          spellCheck
          placeholder={voice.listening ? "Đang nghe… hãy nói nội dung bạn muốn viết" : placeholder}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => {
            if (mirrorRef.current) mirrorRef.current.scrollTop = e.currentTarget.scrollTop;
          }}
        />
      </div>
      <div className={chat.bar}>
        <div className={chat.tools}>
          {tools}
          {voice.listening && <span className={chat.listenHint}>Đang nghe…</span>}
        </div>
        <span className={s.count} data-over={over ? "1" : "0"} data-i18n-skip>{total}/{maxLength}</span>
        {voice.supported && (
          <button
            type="button"
            className={`${chat.ico} ${chat.mic}`}
            data-on={voice.listening ? "1" : "0"}
            aria-pressed={voice.listening}
            title={voice.listening ? "Bấm để dừng nghe" : "Nói để nhập nội dung"}
            aria-label={voice.listening ? "Dừng nghe" : "Nhập bằng giọng nói"}
            onClick={voice.toggle}
          >
            {voice.listening ? <span className={chat.eq} aria-hidden><i /><i /><i /><i /><i /></span> : <CuIcon name="wave" size={16} />}
          </button>
        )}
      </div>
    </div>
  );
}
