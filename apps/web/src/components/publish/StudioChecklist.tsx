"use client";

import { useState } from "react";
import { postFormat, type PostItem, type VideoItem } from "@/lib/publish/types";
import { studioTasks, youtubeIdOf, type StudioKey } from "@/lib/publish/yt-extras";
import { ApiError, api } from "./api";
import f from "./youtube-funnel.module.css";

/** Việc phải làm tay ở YouTube Studio (video liên quan, ghim bình luận, thẻ, end screen) theo kế hoạch đã lưu; tick khi đã xong. */
export function StudioChecklist({ post, video }: { post: PostItem; video: VideoItem }) {
  const [ticked, setTicked] = useState<Partial<Record<StudioKey, boolean>>>({});
  const [err, setErr] = useState<string | null>(null);
  const tasks = studioTasks(postFormat("youtube", video), post.options).map((t) => ({ ...t, done: ticked[t.key] ?? t.done }));
  if (!tasks.length) return null;
  const id = youtubeIdOf(post.remoteUrl ?? "");
  const doneCount = tasks.filter((t) => t.done).length;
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
    <section className={f.check}>
      <div className={f.checkHead}>
        <h3 className={f.checkTitle}>Việc ở YouTube Studio</h3>
        <span className={f.pill} data-all={doneCount === tasks.length}>{`${doneCount}/${tasks.length}`}</span>
      </div>
      <div className={f.bar} aria-hidden><i style={{ width: `${(doneCount / tasks.length) * 100}%` }} /></div>
      <ul className={f.tasks}>
        {tasks.map((t) => (
          <li key={t.key}>
            <button type="button" role="checkbox" aria-checked={t.done} className={f.task} data-done={t.done} onClick={() => toggle(t.key, !t.done)}>
              <span className={f.tick} aria-hidden>✓</span>
              <span className={f.taskBody}>
                <span className={f.taskTitle} data-i18n-skip>{t.title}</span>
                <span className={f.taskDetail} data-i18n-skip>{t.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {id && <a href={`https://studio.youtube.com/video/${id}/edit`} target="_blank" rel="noreferrer" className={f.open}>Mở video trong YouTube Studio ↗</a>}
      {err && <span className={f.err} data-i18n-skip>{err}</span>}
    </section>
  );
}
