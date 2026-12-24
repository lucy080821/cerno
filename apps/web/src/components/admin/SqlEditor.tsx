"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { MAX_SQL, suggest, tokenize, type SqlTable, type TokenKind } from "@/lib/admin/sql";
import { Icon } from "./icons";
import q from "./sql.module.css";

const CLASS: Record<TokenKind, string | undefined> = { keyword: q.tKey, string: q.tStr, number: q.tNum, comment: q.tCom, func: q.tFn, text: undefined };

/** Chèn chữ tại con trỏ mà vẫn hoàn tác (Ctrl+Z) được; `execCommand` là cách duy nhất giữ lịch sử của textarea. */
export function insertText(el: HTMLTextAreaElement, text: string) {
  el.focus();
  document.execCommand("insertText", false, text);
}

/** Ô soạn SQL: cùng kỹ thuật với `CaptionEditor` (lớp màu phía sau, textarea chữ trong suốt phía trên), thêm số dòng. Hai lớp phải cùng font/đệm. */
export function SqlEditor({ value, tables, onChange, onRun, areaRef }: { value: string; tables: SqlTable[]; onChange(v: string): void; onRun(): void; areaRef: RefObject<HTMLTextAreaElement | null> }) {
  const mirror = useRef<HTMLPreElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const leave = useRef(false);
  const lines = value.split("\n").length;
  const list = useRef<HTMLUListElement>(null);
  const [hint, setHint] = useState<ReturnType<typeof suggest>>(null);
  const [sel, setSel] = useState(0);

  const ask = (el: HTMLTextAreaElement, force = false) => {
    const h = el.selectionStart === el.selectionEnd ? suggest(el.value, el.selectionStart, tables, force) : null;
    setHint(h);
    // Chưa gõ chữ nào thì không chọn sẵn, để Enter vẫn là xuống dòng.
    setSel(h?.word ? 0 : -1);
  };
  const accept = (i: number) => {
    const el = areaRef.current;
    const x = hint?.items[i];
    if (!el || !hint || !x) return;
    el.setSelectionRange(hint.from, el.selectionStart);
    setHint(null);
    insertText(el, x.insert);
  };
  /** Đặt danh sách ngay dưới chữ đang gõ, đo trên lớp màu. Chia cho tỉ lệ vì globals.css thu nhỏ trang bằng `zoom`. */
  const place = () => {
    const pre = mirror.current, ul = list.current, box = pre?.parentElement;
    if (!hint || !pre || !ul || !box) return;
    const walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
    let left = hint.from, node = walk.nextNode() as Text | null;
    while (node && left > node.length) { left -= node.length; node = walk.nextNode() as Text | null; }
    if (!node) return;
    const range = document.createRange();
    range.setStart(node, left);
    // Vùng chọn rỗng ở đầu dòng không có toạ độ, nên đo ký tự kế tiếp.
    range.setEnd(node, Math.min(left + 1, node.length));
    const b = box.getBoundingClientRect();
    const k = b.width / box.offsetWidth || 1;
    const rects = range.getClientRects();
    const r = rects[rects.length - 1] ?? range.getBoundingClientRect();
    const x = (r.left - b.left) / k, top = (r.top - b.top) / k, bottom = (r.bottom - b.top) / k;
    const up = bottom + ul.offsetHeight + 6 > box.offsetHeight && top > box.offsetHeight - bottom;
    ul.style.maxHeight = `${Math.min(230, Math.max(60, (up ? top : box.offsetHeight - bottom) - 10))}px`;
    ul.style.left = `${Math.max(4, Math.min(x - 8, box.offsetWidth - ul.offsetWidth - 8))}px`;
    ul.style.top = up ? "auto" : `${bottom + 4}px`;
    ul.style.bottom = up ? `${box.offsetHeight - top + 4}px` : "auto";
  };
  useLayoutEffect(place);
  useLayoutEffect(() => { list.current?.children[sel]?.scrollIntoView({ block: "nearest" }); }, [sel, hint]);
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
          aria-autocomplete="list"
          aria-controls={hint ? "sql-hints" : undefined}
          aria-activedescendant={hint && sel >= 0 ? `sql-hint-${sel}` : undefined}
          onChange={(e) => { onChange(e.target.value); ask(e.target); }}
          onBlur={() => setHint(null)}
          onClick={() => setHint(null)}
          onScroll={(e) => {
            const { scrollTop, scrollLeft } = e.currentTarget;
            if (mirror.current) mirror.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
            if (gutter.current) gutter.current.style.transform = `translateY(${-scrollTop}px)`;
            place();
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (hint && !e.ctrlKey && !e.metaKey && !e.altKey) {
              const n = hint.items.length;
              const act = e.key === "ArrowDown" ? () => setSel((sel + 1) % n)
                : e.key === "ArrowUp" ? () => setSel(sel <= 0 ? n - 1 : sel - 1)
                : e.key === "Escape" ? () => setHint(null)
                : (e.key === "Enter" && !e.shiftKey && sel >= 0) || (e.key === "Tab" && !e.shiftKey) ? () => accept(Math.max(sel, 0))
                : null;
              if (act) {
                e.preventDefault();
                return act();
              }
            }
            if (/^(Arrow|Home|End|Page)/.test(e.key)) setHint(null);
            if (e.key === " " && e.ctrlKey) {
              e.preventDefault();
              return ask(e.currentTarget, true);
            }
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              setHint(null);
              onRun();
            } else if (e.key === "Tab" && !e.shiftKey && !leave.current) {
              e.preventDefault();
              insertText(e.currentTarget, "  ");
            }
            // Esc rồi Tab = rời ô soạn, để người dùng bàn phím không bị kẹt.
            leave.current = e.key === "Escape";
          }}
        />
        {hint ? (
          <ul ref={list} id="sql-hints" className={q.hints} role="listbox" aria-label="Gợi ý">
            {hint.items.map((x, i) => (
              <li key={`${x.icon}-${x.label}-${x.detail}`} id={`sql-hint-${i}`} role="option" aria-selected={i === sel} className={i === sel ? q.hintOn : ""} onMouseDown={(e) => { e.preventDefault(); accept(i); }}>
                <Icon name={x.icon} /><span>{x.label}</span><small>{x.detail}</small>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
