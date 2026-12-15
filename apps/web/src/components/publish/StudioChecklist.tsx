"use client";

import { useState } from "react";
import { postFormat, type PostItem, type VideoItem } from "@/lib/publish/types";
import { studioTasks, youtubeIdOf, type StudioKey } from "@/lib/publish/yt-extras";
import { ApiError, api } from "./api";
import s from "./library.module.css";

/** Việc phải làm tay ở YouTube Studio (video liên quan, ghim bình luận, thẻ, end screen) theo kế hoạch đã lưu; tick khi đã xong. */
export function StudioChecklist({ post, video }: { post: PostItem; video: VideoItem }) {
  const [ticked, setTicked] = useState<Partial<Record<StudioKey, boolean>>>({});
  const [err, setErr] = useState<string | null>(null);
  const tasks = studioTasks(postFormat("youtube", video), post.options).map((t) => ({ ...t, done: ticked[t.key] ?? t.done }));
  if (!tasks.length) return null;
  const id = youtubeIdOf(post.remoteUrl ?? "");
  const toggle = async (key: StudioKey, done: boolean) => {
    setTicked((t) => ({ ...t, [key]: done }));
    setErr(null);
    try {
      await api.studioTick(post.id, key, done);
    } catch (e) {
      setTicked((t) => ({ ...t, [key]: !done }));
      setErr(e instanceof ApiError ? e.message : "Không lưu được, thử lại sau.");
    }
  };
  return (
    <>
      <h3 className={s.sec}>Việc ở YouTube Studio</h3>
      {tasks.map((t) => (
        <label key={t.key} style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: "6px 0", lineHeight: 1.45 }}>
          <input type="checkbox" checked={t.done} onChange={(e) => toggle(t.key, e.target.checked)} style={{ marginTop: 3 }} />
          <span>
            <strong style={t.done ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{t.title}</strong>
            <br />
            <span className={s.faint} data-i18n-skip>{t.detail}</span>
          </span>
        </label>
      ))}
      {id && <a href={`https://studio.youtube.com/video/${id}/edit`} target="_blank" rel="noreferrer" className={s.pfLink}>Mở video trong YouTube Studio ↗</a>}
      {err && <p className={s.faint} data-i18n-skip>{err}</p>}
    </>
  );
}
