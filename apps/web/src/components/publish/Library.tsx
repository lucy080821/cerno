"use client";

import { useMemo, useRef, useState } from "react";
import { MAX_VIDEO_BYTES } from "@/lib/limits";
import { PLATFORMS, PLATFORM_LABEL, STATUS_LABEL, type PostStatus } from "@/lib/publish/types";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, api, uploadVideo } from "./api";
import type { PublishData } from "./PublishView";
import s from "./publish.module.css";

interface Upload {
  key: string;
  name: string;
  pct: number;
  error?: string;
}

const ACCEPT = ["video/mp4", "video/quicktime", "video/webm"];
const fmtDuration = (sec: number | null) => (sec === null ? "" : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);
const fmtMb = (b: number | null) => (b === null ? "" : `${(b / 1024 / 1024).toFixed(1)} MB`);

/** Lưới video + kéo thả để tải lên (gửi thẳng lên Storage, có thanh tiến độ), lọc theo trạng thái/thẻ. */
export function Library({ data, onOpen, onGoAccounts }: { data: PublishData; onOpen: (id: string) => void; onGoAccounts: () => void }) {
  const dialog = useDialog();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [filter, setFilter] = useState<"all" | "unposted" | "scheduled" | "published" | "failed">("all");
  const [tag, setTag] = useState("");
  const [q, setQ] = useState("");

  async function addFiles(files: FileList | File[]) {
    for (const file of Array.from(files)) {
      const key = `${file.name}-${file.size}-${Date.now()}`;
      if (!ACCEPT.includes(file.type)) {
        setUploads((u) => [...u, { key, name: file.name, pct: 0, error: "Chỉ nhận video MP4, MOV hoặc WebM." }]);
        continue;
      }
      if (file.size > MAX_VIDEO_BYTES) {
        setUploads((u) => [...u, { key, name: file.name, pct: 0, error: `Video lớn hơn ${MAX_VIDEO_BYTES / 1024 / 1024} MB.` }]);
        continue;
      }
      setUploads((u) => [...u, { key, name: file.name, pct: 0 }]);
      try {
        await uploadVideo(file, (pct) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))));
        setUploads((u) => u.filter((x) => x.key !== key));
        await data.reload();
      } catch (e) {
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: e instanceof ApiError ? e.message : "Tải lên thất bại." } : x)));
      }
    }
  }

  const tags = useMemo(() => [...new Set((data.videos ?? []).flatMap((v) => v.tags))].sort(), [data.videos]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data.videos ?? []).filter((v) => {
      if (tag && !v.tags.includes(tag)) return false;
      if (needle && !v.title.toLowerCase().includes(needle)) return false;
      const st = v.posts.map((p) => p.status);
      if (filter === "unposted") return st.length === 0 || st.every((x) => x === "draft" || x === "canceled");
      if (filter === "scheduled") return st.includes("scheduled");
      if (filter === "published") return st.includes("published");
      if (filter === "failed") return st.includes("failed");
      return true;
    });
  }, [data.videos, filter, tag, q]);

  async function remove(id: string, title: string) {
    const ok = await dialog.confirm({
      title: "Xoá video này?",
      message: `Xoá "${title}" khỏi thư viện Cerno, kèm các bài nháp và lịch hẹn của nó. Bài đã đăng trên Facebook, YouTube, TikTok KHÔNG bị gỡ.`,
      confirmText: "Xoá video",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteVideo(id);
      await data.reload();
    } catch (e) {
      await dialog.alert({ title: "Không xoá được", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  const noAccounts = data.accounts.length === 0;

  return (
    <div className={s.form}>
      {noAccounts && (
        <div className={`${s.notice} ${s.info}`}>
          Chưa kết nối tài khoản nào để đăng.{" "}
          <button className={s.link} onClick={onGoAccounts}>Kết nối Facebook, YouTube, TikTok</button>
        </div>
      )}
      <div
        className={s.drop}
        data-over={over}
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void addFiles(e.dataTransfer.files);
        }}
      >
        <strong>Kéo thả video vào đây</strong> hoặc bấm để chọn file
        <div className={s.small}>MP4, MOV, WebM · tối đa {MAX_VIDEO_BYTES / 1024 / 1024} MB mỗi video · video dọc 9:16 hợp nhất cho Reels, Shorts, TikTok</div>
        <input ref={input} type="file" accept={ACCEPT.join(",")} multiple hidden onChange={(e) => e.target.files && void addFiles(e.target.files)} />
      </div>
      {uploads.length > 0 && (
        <div className={s.uploads}>
          {uploads.map((u) => (
            <div key={u.key}>
              <div className={s.row}>
                <span data-i18n-skip>{u.name}</span>
                <span className={s.spacer} />
                {u.error ? (
                  <>
                    <span className={s.danger}>{u.error}</span>
                    <button className={s.link} onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>Đóng</button>
                  </>
                ) : (
                  <span className={s.muted}>{u.pct}%</span>
                )}
              </div>
              {!u.error && (
                <div className={s.bar}>
                  <div className={s.barFill} style={{ width: `${u.pct}%` }} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className={s.filters}>
        <input className={s.input} placeholder="Tìm theo tên video" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={s.select} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Lọc theo trạng thái">
          <option value="all">Mọi trạng thái</option>
          <option value="unposted">Chưa đăng</option>
          <option value="scheduled">Đã hẹn giờ</option>
          <option value="published">Đã đăng</option>
          <option value="failed">Có lỗi</option>
        </select>
        {tags.length > 0 && (
          <select className={s.select} value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Lọc theo thẻ">
            <option value="">Mọi thẻ</option>
            {tags.map((t) => (
              <option key={t} value={t} data-i18n-skip>{t}</option>
            ))}
          </select>
        )}
      </div>
      {data.videos === null ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <p className={s.muted}>{data.videos.length === 0 ? "Chưa có video nào. Tải video đầu tiên lên để bắt đầu." : "Không có video nào khớp bộ lọc."}</p>
      ) : (
        <div className={s.grid}>
          {shown.map((v) => (
            <div key={v.id} className={s.card} role="button" tabIndex={0} onClick={() => onOpen(v.id)} onKeyDown={(e) => e.key === "Enter" && onOpen(v.id)}>
              {v.thumbnailUrl ? <img className={s.thumb} src={v.thumbnailUrl} alt={v.title} loading="lazy" /> : <div className={s.thumbEmpty}>▶</div>}
              <div className={s.cardBody}>
                <div className={s.cardTitle} data-i18n-skip>{v.title || "(chưa đặt tên)"}</div>
                <div className={`${s.small} ${s.muted}`}>
                  {[fmtDuration(v.durationSec), fmtMb(v.sizeBytes), v.status === "uploading" ? "Đang tải lên" : ""].filter(Boolean).join(" · ")}
                </div>
                <div className={s.dots}>
                  {PLATFORMS.map((p) => {
                    const post = v.posts.find((x) => x.platform === p);
                    if (!post) return null;
                    return (
                      <span key={p} className={s.dot} data-s={post.status} title={`${PLATFORM_LABEL[p]}: ${STATUS_LABEL[post.status as PostStatus]}`}>
                        {p === "facebook" ? "FB" : p === "youtube" ? "YT" : "TT"} · {STATUS_LABEL[post.status as PostStatus]}
                      </span>
                    );
                  })}
                </div>
                <div className={s.row}>
                  <button className={s.link} onClick={(e) => { e.stopPropagation(); onOpen(v.id); }}>Soạn bài</button>
                  <span className={s.spacer} />
                  <button className={`${s.link} ${s.danger}`} onClick={(e) => { e.stopPropagation(); void remove(v.id, v.title); }}>Xoá</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
