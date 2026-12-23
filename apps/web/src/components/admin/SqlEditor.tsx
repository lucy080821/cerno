"use client";

import { useRef, type RefObject } from "react";
import { MAX_SQL, tokenize, type TokenKind } from "@/lib/admin/sql";
import q from "./sql.module.css";

const CLASS: Record<TokenKind, string | undefined> = { keyword: q.tKey, string: q.tStr, number: q.tNum, comment: q.tCom, func: q.tFn, text: undefined };

/** Chèn chữ tại con trỏ mà vẫn hoàn tác (Ctrl+Z) được; `execCommand` là cách duy nhất giữ lịch sử của textarea. */
export function insertText(el: HTMLTextAreaElement, text: string) {
  el.focus();
  document.execCommand("insertText", false, text);
}

/** Ô soạn SQL: cùng kỹ thuật với `CaptionEditor` (lớp màu phía sau, textarea chữ trong suốt phía trên), thêm số dòng. Hai lớp phải cùng font/đệm. */
export function SqlEditor({ value, onChange, onRun, areaRef }: { value: string; onChange(v: string): void; onRun(): void; areaRef: RefObject<HTMLTextAreaElement | null> }) {
  const mirror = useRef<HTMLPreElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const leave = useRef(false);
  const lines = value.split("\n").length;
  return (
    <div className={q.code} data-i18n-skip>
      <div className={q.gutter} aria-hidden><div ref={gutter}>{Array.from({ length: lines }, (_, i) => <span key={i}>{i + 1}</span>)}</div></div>
      <div className={q.stack}>
        <pre ref={mirror} className={q.mirror} aria-hidden>{tokenize(value).map((t, i) => <span key={i} className={CLASS[t.kind]}>{t.text}</span>)}{"\n"}</pre>
        <textarea
          ref={areaRef}
          className={q.input}
          value={value}
          aria-label="SQL"
          placeholder="select platform, count(*) from posts group by 1"
          maxLength={MAX_SQL}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => {
            const { scrollTop, scrollLeft } = e.currentTarget;
            if (mirror.current) mirror.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
            if (gutter.current) gutter.current.style.transform = `translateY(${-scrollTop}px)`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onRun();
            } else if (e.key === "Tab" && !e.shiftKey && !leave.current) {
              e.preventDefault();
              insertText(e.currentTarget, "  ");
            }
            // Esc rồi Tab = rời ô soạn, để người dùng bàn phím không bị kẹt.
            leave.current = e.key === "Escape";
          }}
        />
      </div>
    </div>
  );
}
