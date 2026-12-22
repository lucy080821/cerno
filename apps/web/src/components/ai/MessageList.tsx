"use client";

import Link from "next/link";
import { useState, type RefObject } from "react";
import { ActionRow } from "@/components/chat-ui/ActionRow";
import { CuIcon } from "@/components/chat-ui/Icons";
import { Spinner } from "@/components/Spinner";
import type { Msg } from "@/lib/ai-chat/client";
import { visualsOf, type Visual } from "@/lib/ai-chat/visual";
import { useSidebarData } from "@/lib/shell/use-sidebar";
import { Visuals } from "./ChatVisual";
import { Report } from "./Report";
import styles from "./ai.module.css";

export interface LiveAnswer {
  /** Chữ đang được viết. */
  draft: string;
  /** Biểu đồ/thẻ KPI đã có trong lượt đang chạy. */
  visuals: Visual[];
  /** Dòng trạng thái ("Đang tính doanh thu…"). */
  status: string;
}

interface Props {
  messages: Msg[];
  /** Có khi AI đang trả lời. */
  live: LiveAnswer | null;
  error: { message: string; question: string; quota?: boolean } | null;
  copiedId: string | null;
  onCopy(m: Msg): void;
  onRetry(question: string): void;
  /** Hỏi lại câu hỏi đã dẫn tới câu trả lời này. Bỏ trống = ẩn nút. */
  onRegenerate?(m: Msg): void;
  endRef: RefObject<HTMLDivElement | null>;
}

/** Ảnh đại diện tròn của người dùng (ảnh Google nếu có, không thì hình người trên nền gradient logo). */
function Avatar() {
  const data = useSidebarData();
  const [broken, setBroken] = useState(false);
  const src = data?.avatar ?? null;
  return (
    <span className={styles.avatar} aria-hidden>
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        <CuIcon name="user" size={13} />
      )}
    </span>
  );
}

/**
 * Cuộc trò chuyện: câu hỏi (viên thuốc căn phải kèm avatar), câu trả lời (căn trái, không khung: hình + báo cáo + hàng icon hành động),
 * câu đang viết dở với dòng trạng thái, và lỗi.
 */
export function MessageList({ messages, live, error, copiedId, onCopy, onRetry, onRegenerate, endRef }: Props) {
  const [info, setInfo] = useState<string | null>(null);
  return (
    <div className={styles.msgs}>
      {messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className={styles.userMsg}>
            <div data-i18n-skip>{m.content}</div>
            <Avatar />
          </div>
        ) : (
          <article key={m.id} className={styles.aiMsg}>
            <Visuals items={visualsOf(m.meta)} />
            <Report text={m.content} />
            <ActionRow
              tone="light"
              items={[
                { icon: "copy", label: copiedId === m.id ? "Đã sao chép" : "Sao chép", onClick: () => onCopy(m), done: copiedId === m.id },
                ...(onRegenerate ? [{ icon: "refresh" as const, label: "Hỏi lại", onClick: () => onRegenerate(m) }] : []),
                { icon: "info", label: "Thông tin câu trả lời", onClick: () => setInfo((cur) => (cur === m.id ? null : m.id)) },
              ]}
              note={m.meta.provider === "anthropic" ? "Trả lời bởi Claude (AI nâng cao)" : undefined}
            />
            {info === m.id && (
              <div className={styles.aiInfo} data-i18n-skip={Array.isArray(m.meta.sources) ? true : undefined}>
                {Array.isArray(m.meta.sources) && m.meta.sources.length > 0 ? (m.meta.sources as string[]).join(", ") : "Câu trả lời không dùng nguồn dữ liệu nào."}
              </div>
            )}
          </article>
        ),
      )}
      {live && (
        <article className={styles.aiMsg}>
          <Visuals items={live.visuals} />
          {live.draft ? <Report text={live.draft} /> : null}
          <div className={styles.working}><Spinner size={14} label="" /><span>{live.status || "AI đang tra cứu số liệu…"}</span></div>
        </article>
      )}
      {error && (
        <div className={styles.errBox} role="alert">
          <span>{error.message}</span>
          <span className={styles.errActions}>
            {error.quota && <Link href="/upgrade" target="_blank" className={styles.errLink}>Liên hệ nâng cấp</Link>}
            <button type="button" onClick={() => onRetry(error.question)}>Hỏi lại</button>
          </span>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
