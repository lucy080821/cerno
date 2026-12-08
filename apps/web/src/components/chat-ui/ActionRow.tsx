"use client";

import type { ReactNode } from "react";
import { CuIcon, type IconName } from "./Icons";
import s from "./chat-ui.module.css";

export interface ActionItem {
  icon: IconName;
  label: string;
  onClick(): void;
  /** Đã làm xong (vd vừa sao chép): đổi sang dấu tick và màu ngọc. */
  done?: boolean;
}

/** Hàng icon nhỏ dưới mỗi câu trả lời xong (sao chép, hỏi lại, thông tin…). `note` là chữ phụ ở cuối hàng. */
export function ActionRow({ items, note, tone = "dark" }: { items: ActionItem[]; note?: ReactNode; tone?: "dark" | "light" }) {
  return (
    <div className={`${s.cu} ${s.actions}`} data-tone={tone}>
      {items.map((a) => (
        <button key={a.label} type="button" className={s.act} data-done={a.done ? "1" : "0"} title={a.label} aria-label={a.label} onClick={a.onClick}>
          <CuIcon name={a.done ? "check" : a.icon} size={15} />
        </button>
      ))}
      {note ? <span className={s.actNote}>{note}</span> : null}
    </div>
  );
}
