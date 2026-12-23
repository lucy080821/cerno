"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { KIND_LABEL, type NotificationItem } from "@/lib/notifications";
import { timeAgo } from "@/lib/publish/library";
import { TOUR_HREF } from "@/lib/shell/tour";
import { useLang } from "@/lib/i18n/store";
import { NavIcon } from "./NavIcon";
import styles from "./shellbar.module.css";

const POLL_MS = 5 * 60_000;

const mark = (keys: string[], clicked = false) =>
  // keepalive: bấm nút là rời trang ngay, yêu cầu vẫn phải tới máy chủ.
  fetch("/api/notifications", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ keys, clicked }) }).catch(() => null);

/** Chuông ở thanh trên: tin từ Cerno và việc cần xử lý của chính người dùng. Mở chuông là đã đọc. */
export function NotificationBell() {
  const lang = useLang((s) => s.lang);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set<string>());

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const next = ((await res.json()) as { items: NotificationItem[] }).items;
      setItems(next);
      setFailed(false);
      return next;
    } catch {
      setFailed(true);
      return null;
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Đóng chuông mới bỏ nền xanh, để trong lúc đọc còn thấy tin nào mới.
  useEffect(() => {
    if (open) return;
    setItems((cur) => (seen.current.size && cur ? cur.map((i) => (seen.current.has(i.key) ? { ...i, read: true } : i)) : cur));
  }, [open]);

  const toggle = async () => {
    if (open) return setOpen(false);
    setOpen(true);
    const keys = ((await load()) ?? items ?? []).filter((i) => !i.read).map((i) => i.key);
    if (!keys.length) return;
    keys.forEach((k) => seen.current.add(k));
    void mark(keys);
  };

  const unread = open ? 0 : (items ?? []).filter((i) => !i.read).length;
  return (
    <div className={styles.account} ref={ref}>
      <button type="button" className={styles.bellBtn} data-tour="bell" onClick={() => void toggle()} aria-expanded={open} aria-label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo của bạn"} title="Thông báo của bạn">
        <NavIcon name="bell" size={18} />
        {unread > 0 && <span className={styles.bellBadge} aria-hidden>{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className={`${styles.menu} ${styles.bellPanel}`} role="region" aria-label="Thông báo của bạn">
          <div className={styles.menuName}>Thông báo của bạn</div>
          {items?.map((i) => {
            const en = lang === "en" && i.title_en;
            const own = i.key.startsWith("a:"); // chữ admin tự viết: không dịch bằng từ điển
            return (
              <article key={i.key} className={styles.note} data-new={i.read ? undefined : "1"}>
                <div className={styles.noteMeta}>
                  <span>{i.kind === "alert" ? "Cần xử lý" : KIND_LABEL[i.kind]}</span>
                  {i.at && !i.undated && <time dateTime={i.at}>{timeAgo(i.at)}</time>}
                </div>
                <b data-i18n-skip={own || undefined}>{en ? i.title_en : i.title}</b>
                {i.subject && <span className={styles.noteSubject} data-i18n-skip>{i.subject}</span>}
                {i.body && <p data-i18n-skip={own || undefined}>{en ? i.body_en : i.body}</p>}
                <div className={styles.noteActions}>
                  {i.link && (
                    <a href={i.link} {...(i.link.startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" })} onClick={() => { void mark([i.key], true); setOpen(false); }} className={i.link === TOUR_HREF ? styles.noteStart : undefined}>{i.link === TOUR_HREF ? "Bắt đầu hướng dẫn" : "Xem chi tiết"}</a>
                  )}
                  {i.link === TOUR_HREF && <button type="button" onClick={() => setOpen(false)}>Để sau</button>}
                </div>
              </article>
            );
          })}
          {!items?.length && <p className={styles.noteEmpty}>{failed ? "Chưa tải được thông báo. Thử lại sau." : items ? "Chưa có thông báo nào" : "Đang tải…"}</p>}
        </div>
      )}
    </div>
  );
}
