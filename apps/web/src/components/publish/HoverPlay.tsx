"use client";

import { useEffect, useRef, useState } from "react";
import type { VideoItem } from "@/lib/publish/types";
import { api } from "./api";
import { loadLibraryPrefs, useLibraryPrefs } from "./library-store";
import s from "./library.module.css";

/** Chờ một nhịp để lướt chuột ngang lưới không tải hàng loạt video. */
const DELAY_MS = 300;
/** Link xem có chữ ký sống 1 giờ. */
const URL_TTL_MS = 50 * 60_000;
const urls = new Map<string, { url: string; at: number }>();

// shortcut: dùng chung API chi tiết (kèm cả lời thoại), tách API chỉ trả link nếu thư viện nhiều video dài thấy chậm.
async function playUrl(id: string): Promise<string | null> {
  const hit = urls.get(id);
  if (hit && Date.now() - hit.at < URL_TTL_MS) return hit.url;
  const { url } = await api.videoUrl(id);
  if (url) urls.set(id, { url, at: Date.now() });
  return url;
}

/** Lớp phủ trên ảnh bìa: rê CHUỘT vào thì phát video không tiếng, rời ra thì dừng và ngừng tải. Đặt ngay sau ảnh bìa, trước nhãn. */
export function HoverPlay({ video }: { video: VideoItem }) {
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const el = useRef<HTMLVideoElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /** Tăng mỗi lần dừng: link về muộn sau khi chuột đã rời thì bỏ. */
  const turn = useRef(0);

  const stop = () => {
    turn.current++;
    window.clearTimeout(timer.current);
    setUrl(null);
    setPlaying(false);
  };
  const start = () => {
    loadLibraryPrefs();
    const mine = ++turn.current;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!useLibraryPrefs.getState().prefs.hoverPlay || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      playUrl(video.id).then((u) => mine === turn.current && setUrl(u)).catch(() => undefined);
    }, DELAY_MS);
  };

  useEffect(() => () => { turn.current++; window.clearTimeout(timer.current); }, []);
  useEffect(() => {
    const v = el.current;
    if (!v || !url) return;
    v.src = url;
    v.play().catch(() => undefined);
    // Gỡ src: thẻ video chỉ bị tháo khỏi trang vẫn có thể tải tiếp.
    return () => { v.removeAttribute("src"); v.load(); };
  }, [url]);

  if (video.kind === "image" || video.status !== "ready") return null;
  return (
    <span className={s.hoverPlay} aria-hidden onPointerEnter={(e) => e.pointerType === "mouse" && start()} onPointerLeave={stop} onClick={stop}>
      {url && <video ref={el} data-on={playing} muted loop playsInline onPlaying={() => setPlaying(true)} onError={() => { urls.delete(video.id); stop(); }} />}
    </span>
  );
}
