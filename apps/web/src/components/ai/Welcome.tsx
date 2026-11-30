"use client";

import Link from "next/link";
import { aiCopy } from "@/lib/verticals/ai";
import type { VerticalId } from "@/lib/verticals/registry";
import styles from "./ai.module.css";

/** Màn hình trống của khung chat: lời giới thiệu và các câu gợi ý theo subdomain để bấm hỏi ngay (hoặc nhắc thêm nguồn khi chưa có nguồn nào). */
export function Welcome({ noSources, onAsk, vertical = null }: { noSources: boolean; onAsk(question: string): void; vertical?: VerticalId | null }) {
  const copy = aiCopy(vertical);
  return (
    <div className={styles.emptyBox}>
      <h2>{copy.title}</h2>
      <p>{copy.lead}</p>
      {noSources ? (
        <p>Bạn chưa có nguồn dữ liệu nào. <Link href="/sources">Thêm nguồn dữ liệu</Link> để bắt đầu.</p>
      ) : (
        <div className={styles.sugs}>
          {copy.suggestions.map((s) => (
            <button key={s} type="button" className={styles.sug} onClick={() => onAsk(s)}>{s}</button>
          ))}
        </div>
      )}
    </div>
  );
}
