"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChatDock } from "@/components/ai/ChatDock";
import { GlobalBar } from "@/components/shell/GlobalBar";
import { QuickTour } from "@/components/shell/QuickTour";
import { useShell } from "@/lib/shell/store";
import { isPublishOnly, verticalById, type VerticalId } from "@/lib/verticals/registry";
import { Sidebar } from "./Sidebar";
import styles from "./shell.module.css";

/**
 * Khung của mọi trang sau đăng nhập: thanh trên cố định, thanh bên (nút 3 gạch ẩn/hiện), vùng nội dung và khung chat AI bên phải.
 * Trạng thái ẩn/hiện nằm ở `useShell` và được gắn thành thuộc tính `data-*` để CSS quyết định; nhờ vậy trang không bị dựng lại.
 * Ở trang Hỏi AI (đã là chat toàn màn hình) khung bên phải được ẩn nhưng vẫn giữ nguyên, nên cuộc trò chuyện đang viết không bị mất.
 */
export function ShellFrame({ children, vertical = null }: { children: ReactNode; vertical?: VerticalId | null }) {
  const side = useShell((s) => s.side);
  const chat = useShell((s) => s.chat);
  const rail = useShell((s) => s.rail);
  const pathname = usePathname();
  const only = isPublishOnly(vertical);
  const fullChat = pathname === "/ai";
  return (
    <div className={styles.frame} data-side={side} data-rail={rail ? "1" : "0"} data-chat={chat && !fullChat ? "1" : "0"} data-tone={only ? "light" : undefined} data-accent={only ? "blue" : undefined}>
      <GlobalBar hideChat={fullChat} vertical={vertical} home={vertical ? verticalById(vertical).entry : "/overview"} />
      <div className={styles.row}>
        <Suspense fallback={null}><Sidebar vertical={vertical} /></Suspense>
        <div className={styles.backdrop} onClick={() => useShell.getState().closeSide()} aria-hidden />
        <div className={styles.main}>{children}</div>
        <aside className={styles.dock} aria-label="Hỏi AI"><ChatDock vertical={vertical} /></aside>
      </div>
      {only && <Suspense fallback={null}><QuickTour /></Suspense>}
    </div>
  );
}
