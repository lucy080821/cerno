"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Nhập liệu bằng giọng nói qua Web Speech API (SpeechRecognition). Chữ hiện dần vào ô nhập khi đang nói (interim),
 * bấm lần nữa để dừng. Trình duyệt không hỗ trợ (vd Firefox) thì `supported` = false và giao diện ẩn nút.
 * Lưu ý riêng tư: Chrome/Edge gửi âm thanh tới dịch vụ nhận dạng giọng nói của Google/Microsoft; Cerno không nhận âm thanh.
 */

/** Phần tối thiểu của SpeechRecognition mà ta dùng (TypeScript chưa có kiểu chuẩn). */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
type RecognitionCtor = new () => Recognition;

export type VoiceError = "denied" | "no-mic" | "network" | "unsupported" | "other";

function ctorOf(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => ctorOf() !== null;

/** Ngôn ngữ nhận dạng theo ngôn ngữ giao diện. */
export const voiceLang = (lang: "vi" | "en") => (lang === "en" ? "en-US" : "vi-VN");

/** Ghép chữ đang có trong ô nhập với phần vừa nói: tự thêm một dấu cách nếu cần, bỏ khoảng trắng thừa ở đầu/cuối phần nói. */
export function joinTranscript(base: string, spoken: string): string {
  const s = spoken.replace(/\s+/g, " ").trim();
  if (!s) return base;
  if (!base) return s;
  return /\s$/.test(base) ? base + s : `${base} ${s}`;
}

/** Đổi mã lỗi của SpeechRecognition thành loại lỗi dễ hiểu; `null` = bỏ qua (không có tiếng nói, người dùng tự dừng). */
export function mapVoiceError(code: string | undefined): VoiceError | null {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "denied";
    case "audio-capture":
      return "no-mic";
    case "network":
      return "network";
    case "no-speech":
    case "aborted":
      return null;
    default:
      return "other";
  }
}

interface Options {
  lang: "vi" | "en";
  /** Giá trị hiện tại của ô nhập (đọc lúc bắt đầu nghe để nối tiếp chữ đã gõ). */
  getValue(): string;
  /** Cập nhật ô nhập với chữ đã nhận dạng. */
  onText(value: string): void;
  onError(kind: VoiceError): void;
}

export function useVoiceInput({ lang, getValue, onText, onError }: Options) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const cb = useRef({ getValue, onText, onError });
  cb.current = { getValue, onText, onError };

  // Chỉ biết có hỗ trợ sau khi trang hiện (tránh lệch giữa máy chủ và trình duyệt).
  useEffect(() => setSupported(speechSupported()), []);

  const stop = useCallback(() => {
    const r = recRef.current;
    recRef.current = null;
    setListening(false);
    if (!r) return;
    r.onresult = r.onerror = r.onend = null;
    try {
      r.stop();
    } catch {
      /* đã dừng */
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = ctorOf();
    if (!Ctor) return cb.current.onError("unsupported");
    const r = new Ctor();
    r.lang = voiceLang(lang);
    r.continuous = true;
    r.interimResults = true;
    const base = cb.current.getValue();
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0]?.transcript ?? "";
        if (e.results[i].isFinal) finalText += t;
        else interim += t;
      }
      cb.current.onText(joinTranscript(base, finalText + interim));
    };
    r.onerror = (e) => {
      const kind = mapVoiceError(e.error);
      if (kind) cb.current.onError(kind);
      if (recRef.current === r) stop();
    };
    r.onend = () => {
      if (recRef.current === r) stop();
    };
    recRef.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      recRef.current = null;
      cb.current.onError("other");
    }
  }, [lang, stop]);

  const toggle = useCallback(() => (recRef.current ? stop() : start()), [start, stop]);

  // Đổi ngôn ngữ giao diện giữa chừng thì dừng để lần sau nghe đúng ngôn ngữ; rời trang thì tắt micro.
  useEffect(() => stop, [lang, stop]);

  return { supported, listening, toggle, stop };
}
