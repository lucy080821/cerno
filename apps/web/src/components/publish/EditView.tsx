"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MAX_VIDEO_BYTES } from "@/lib/limits";
import type { VideoItem } from "@/lib/publish/types";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, api, uploadVideo } from "./api";
import { Thumb } from "./Library";
import { groupByPeriod, type GroupBy } from "@/lib/publish/library";
import { VideoEditor } from "./VideoEditor";
import { useLibraryStore } from "./library-store";
import s from "./edit.module.css";

const ACCEPT = ["video/mp4", "video/quicktime", "video/webm"];

/**
 * Trang "Sửa video" (thanh bên): chọn một video trong thư viện hoặc tải video mới rồi mở trình sửa. Bản đã sửa được tải lên
 * thư viện thành video MỚI; video gốc không đổi. Trình sửa chạy hoàn toàn trong trình duyệt (lib/publish/video-render.ts).
 */
export function EditView() {
  const dialog = useDialog();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [videos, setVideos] = useState<VideoItem[] | null>(null);
  const [group, setGroupState] = useState<GroupBy>(() => { try { return (localStorage.getItem("cerno.edit.group") as GroupBy | null) ?? "month"; } catch { return "month"; } });
  const setGroup = (g: GroupBy) => { setGroupState(g); try { localStorage.setItem("cerno.edit.group", g); } catch { /* bỏ qua */ } };
  const [editing, setEditing] = useState<{ file: File; from: string } | null>(null);
  const [busy, setBusy] = useState<{ label: string; pct?: number } | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  useEffect(() => {
    api.videos()
      .then((r) => setVideos(r.videos.filter((v) => v.kind === "video")))
      .catch((e) => {
        setVideos([]);
        setNotice({ text: e instanceof ApiError ? e.message : "Không tải được thư viện video.", tone: "err" });
      });
  }, []);

  /** Tải video từ thư viện về trình duyệt để sửa (link có chữ ký, hết hạn sau ít phút). */
  async function openFromLibrary(v: VideoItem) {
    setBusy({ label: "Đang mở video từ thư viện…" });
    setNotice(null);
    try {
      const { url } = await api.videoUrl(v.id);
      if (!url) throw new ApiError("Video này chưa sẵn sàng để sửa.", 409);
      const res = await fetch(url);
      if (!res.ok) throw new ApiError("Không tải được video từ thư viện.", res.status);
      const blob = await res.blob();
      const name = `${v.title.replace(/\.[^.]+$/, "") || "video"}.mp4`;
      setEditing({ file: new File([blob], name, { type: blob.type || "video/mp4" }), from: v.id });
    } catch (e) {
      setNotice({ text: e instanceof ApiError ? e.message : "Không mở được video này.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  function openNewFile(f: File) {
    if (!ACCEPT.includes(f.type)) return setNotice({ text: "Chỉ nhận video MP4, MOV hoặc WebM.", tone: "err" });
    if (f.size > MAX_VIDEO_BYTES) return setNotice({ text: `Video lớn hơn ${MAX_VIDEO_BYTES / 1024 / 1024 / 1024} GB.`, tone: "err" });
    setNotice(null);
    setEditing({ file: f, from: "" });
  }

  /** Bản đã sửa: tải lên thư viện thành video mới rồi làm mới danh sách. */
  async function saveEdited(out: File) {
    setBusy({ label: "Đang tải video đã sửa lên thư viện…", pct: 0 });
    try {
      await uploadVideo(out, (pct) => setBusy({ label: "Đang tải video đã sửa lên thư viện…", pct }));
      const r = await api.videos();
      setVideos(r.videos.filter((v) => v.kind === "video"));
      useLibraryStore.getState().set(r.videos);
      setNotice({ text: `Đã lưu "${out.name}" vào thư viện như một video mới. Video gốc vẫn được giữ nguyên.`, tone: "ok" });
    } catch (e) {
      await dialog.alert({ title: "Không tải được video đã sửa", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={s.page}>
      <div className={s.bar}>
        <p className={s.lead}>
          Chọn một video trong thư viện hoặc tải video mới để cắt, ghép, thêm chữ, thêm B-roll và xoá khoảng lặng. Bản đã sửa được lưu thành video mới.
        </p>
        <button className={s.primary} onClick={() => fileRef.current?.click()}>Tải video mới để sửa</button>
        <input
          ref={fileRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) openNewFile(f);
          }}
        />
      </div>

      {notice && (
        <div className={notice.tone === "ok" ? s.ok : s.err} role="status">
          {notice.text} {notice.tone === "ok" && <Link href="/publish">Mở thư viện</Link>}
        </div>
      )}

      <h3 className={s.heading}>Từ thư viện video</h3>
      {videos === null ? (
        <Spinner size={28} label="Đang tải thư viện…" />
      ) : videos.length === 0 ? (
        <p className={s.empty}>Thư viện chưa có video nào. Tải video mới ở trên, hoặc tải video trong mục Đăng bài.</p>
      ) : (
        <>
          <select value={group} onChange={(e) => setGroup(e.target.value as GroupBy)} aria-label="Nhóm theo thời gian" className={s.groupSel}>
            <option value="">Không nhóm</option>
            <option value="week">Theo tuần</option>
            <option value="month">Theo tháng</option>
            <option value="year">Theo năm</option>
          </select>
          {groupByPeriod(videos, group).map((g) => (
            <div key={g.key}>
              {g.label && <h4 className={s.groupHead}>{g.label}</h4>}
              <div className={s.grid}>
                {g.items.map((v) => (
                  <button key={v.id} className={s.card} onClick={() => void openFromLibrary(v)} disabled={!!busy} title={v.title}>
                    <Thumb video={v} className={s.thumb} />
                    <span className={s.name}>{v.title}</span>
                    <span className={s.meta}>{v.durationSec ? `${Math.round(v.durationSec)} giây` : "Video"}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </>
      )}

      {editing && (
        <VideoEditor
          file={editing.file}
          videoId={editing.from || undefined}
          onClose={() => setEditing(null)}
          onDone={(out) => {
            setEditing(null);
            void saveEdited(out);
          }}
        />
      )}

      {busy && (
        <div className={s.busy} role="status">
          <div>
            {busy.pct === undefined ? <Spinner size={30} label={busy.label} /> : <><b>{busy.label}</b><div className={s.bar2}><span style={{ width: `${busy.pct}%` }} /></div><small>{busy.pct}%</small></>}
          </div>
        </div>
      )}
    </div>
  );
}
