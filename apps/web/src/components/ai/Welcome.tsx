"use client";

import Link from "next/link";
import { aiCopy } from "@/lib/verticals/ai";
import type { VerticalId } from "@/lib/verticals/registry";
import { CuIcon } from "@/components/chat-ui/Icons";
import styles from "./ai.module.css";

/** Màn hình trống của khung chat: lời giới thiệu theo subdomain (các câu gợi ý nằm ở hàng chip phía trên ô nhập), hoặc nhắc thêm nguồn khi chưa có nguồn nào. */
export function Welcome({ noSources, vertical = null }: { noSources: boolean; vertical?: VerticalId | null }) {
  const copy = aiCopy(vertical);
  return (
    <div className={styles.emptyBox}>
      <span className={styles.emptyLogo} aria-hidden><CuIcon name="spark" size={22} /></span>
      <h2>{copy.title}</h2>
      <p>{copy.lead}</p>
      {noSources && <p>Bạn chưa có nguồn dữ liệu nào. <Link href="/sources">Thêm nguồn dữ liệu</Link> để bắt đầu.</p>}
    </div>
  );
}
