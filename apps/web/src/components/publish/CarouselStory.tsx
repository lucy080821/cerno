"use client";

import { useState } from "react";
import { MAX_CAROUSEL, STORY_PLATFORMS, carouselOf, isStory, platformLabel, type MediaKind, type Platform, type VideoItem } from "@/lib/publish/types";
import { useLibraryStore } from "./library-store";
import c from "./carousel-story.module.css";

/**
 * Hai tuỳ chọn của MỘT bài (lưu ở `options`): Story (Facebook, Instagram; ảnh hoặc video) và carousel nhiều ảnh (bài ảnh trên mọi nền tảng ảnh).
 * Story và carousel loại trừ nhau.
 */
export function CarouselStory({ platform, kind, video, options, onChange }: { platform: Platform; kind: MediaKind; video: VideoItem; options: Record<string, unknown>; onChange: (patch: Record<string, unknown>) => void }) {
  const library = useLibraryStore((st) => st.videos);
  const [picking, setPicking] = useState(false);
  const story = isStory(options);
  const extra = carouselOf(options);
  const byId = new Map((library ?? []).map((v) => [v.id, v]));
  const choices = (library ?? []).filter((v) => v.kind === "image" && v.status === "ready" && v.id !== video.id && !extra.includes(v.id));
  const canStory = STORY_PLATFORMS.includes(platform);
  const set = (ids: string[]) => onChange({ carousel: ids });
  const move = (i: number, d: -1 | 1) => {
    const next = [...extra];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    set(next);
  };

  return (
    <>
      {canStory && (
        <div className={c.box}>
          <label className={c.check}>
            <input type="checkbox" checked={story} disabled={extra.length > 0} onChange={(e) => onChange({ story: e.target.checked || undefined })} />
            Đăng thành Story
          </label>
          <p className={c.hint}>
            {story
              ? `Story của ${platformLabel(platform, kind)} không có chữ bài: caption và hashtag sẽ không được đăng. Dùng ảnh hoặc video dọc 9:16.`
              : extra.length > 0
                ? "Bỏ các ảnh carousel nếu muốn đăng thành Story."
                : "Story tự biến mất sau 24 giờ. Tắt thì đăng như bài thường."}
          </p>
        </div>
      )}
      {kind === "image" && !story && (
        <div className={c.box}>
          <div className={c.head}>
            <strong>Carousel nhiều ảnh</strong>
            <span className={c.hint}>{extra.length + 1}/{MAX_CAROUSEL} ảnh</span>
          </div>
          <p className={c.hint}>Ảnh đang mở là ảnh đầu tiên. Thêm ảnh từ thư viện để đăng thành một bài nhiều ảnh.</p>
          {extra.length > 0 && (
            <ol className={c.list}>
              {extra.map((id, i) => (
                <li key={id} className={c.item}>
                  {byId.get(id)?.thumbnailUrl ? <img src={byId.get(id)!.thumbnailUrl!} alt="" className={c.thumb} /> : <span className={c.thumb} />}
                  <span className={c.name}>{byId.get(id)?.title ?? "Ảnh đã bị xoá"}</span>
                  <button type="button" className={c.btn} aria-label="Lên" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className={c.btn} aria-label="Xuống" disabled={i === extra.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className={c.btn} aria-label="Bỏ ảnh" onClick={() => set(extra.filter((x) => x !== id))}>✕</button>
                </li>
              ))}
            </ol>
          )}
          {extra.length + 1 < MAX_CAROUSEL && (
            <button type="button" className={c.add} onClick={() => setPicking((p) => !p)}>{picking ? "Đóng" : "＋ Thêm ảnh"}</button>
          )}
          {picking && (
            <div className={c.grid}>
              {choices.length === 0 && <p className={c.hint}>Thư viện ảnh chưa có ảnh nào khác.</p>}
              {choices.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={c.pick}
                  title={v.title}
                  onClick={() => {
                    set([...extra, v.id]);
                    if (extra.length + 2 >= MAX_CAROUSEL) setPicking(false);
                  }}
                >
                  {v.thumbnailUrl ? <img src={v.thumbnailUrl} alt={v.title} /> : v.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
