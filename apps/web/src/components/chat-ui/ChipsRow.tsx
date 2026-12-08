"use client";

import s from "./chat-ui.module.css";

/** Hàng chip gợi ý bo tròn viền mảnh phía trên ô nhập; bấm một chip là hỏi luôn. */
export function ChipsRow({ items, onPick, disabled = false, tone = "dark", max }: { items: readonly string[]; onPick(q: string): void; disabled?: boolean; tone?: "dark" | "light"; max?: number }) {
  const list = max ? items.slice(0, max) : items;
  if (list.length === 0) return null;
  return (
    <div className={`${s.cu} ${s.chips}`} data-tone={tone}>
      {list.map((q) => (
        <button key={q} type="button" className={s.chip} disabled={disabled} onClick={() => onPick(q)}>{q}</button>
      ))}
    </div>
  );
}
