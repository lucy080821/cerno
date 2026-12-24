"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PLATFORM_NAME, STATUS_LABEL, isPlatformScheduled, platformsFor, type PostItem, type VideoItem } from "@/lib/publish/types";
import { aspectLabel, postsKey, videoKind, videoState } from "@/lib/publish/library";
import { vnDateTime } from "@/lib/format/vn-time";
import { useDialog } from "@/components/ui/DialogProvider";
import { AnalysisPanel } from "./AnalysisPanel";
import { StudioChecklist } from "./StudioChecklist";
import { RepurposeDialog } from "./RepurposeDialog";
import { PLAN_LIMITS } from "@/lib/limits";
import { useUsageStore } from "./library-store";
import { MIN_SOURCE_SEC } from "@/lib/publish/repurpose";
import type { SearchHit } from "@/lib/publish/search";
import { ApiError, api } from "./api";
import { KIND_LABEL, PlatformRow, StateChip, fmtDuration, fmtSize } from "./Library";
import s from "./library.module.css";
import { PlatformIcon } from "./PlatformIcon";
import { TagPicker } from "./TagPicker";

const fmtViews = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(".", ",")}tr` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")}k` : String(n));
/** dd/mm HH:mm (giờ VN) cho dòng nền tảng. */
const short = (iso: string | null) => (iso ? vnDateTime(iso).replace(/\/\d{4}/, "") : "");

/**
 * Bảng chi tiết bên phải của thư viện: video phát được, tên, trạng thái, thông số (ngày tải, dung lượng, độ phân giải, thời lượng,
 * tỉ lệ), trạng thái từng nền tảng, thẻ (thêm/bỏ được), ghi chú, AI đọc video và các thao tác.
 */
export function VideoDetail({
  video,
  hits,
  onClose,
  onCompose,
  onDelete,
  onRename,
  onTag,
  onEdit,
  onChanged,
}: {
  video: VideoItem;
  /** Chỗ khớp từ khoá đang tìm: bấm để phát từ câu đó. */
  hits?: SearchHit[];
  onClose: () => void;
  onCompose: () => void;
  onDelete: () => void;
  onRename: () => void;
  onTag: (tag: string) => void;
  /** Chỉ ảnh: mở trình sửa ảnh. */
  onEdit?: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const dialog = useDialog();
  const isImage = video.kind === "image";
  const [url, setUrl] = useState<string | null>(null);
  const freePlan = useUsageStore((st) => st.usage?.plan === "free");
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const startAt = useRef(0);
  const playFrom = (sec: number) => {
    startAt.current = sec;
    if (player.current) {
      player.current.currentTime = sec;
      void player.current.play().catch(() => undefined);
    } else setPlaying(true);
  };
  const [repurpose, setRepurpose] = useState(false);
  const [posts, setPosts] = useState<PostItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    api.videoUrl(video.id).then((r) => alive && setUrl(r.url)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [video.id]);

  // Tải lại khi thư viện thấy bài đổi trạng thái (vd đang đăng → đã lên lịch).
  const statusKey = postsKey([video]);
  useEffect(() => {
    let alive = true;
    api.posts({ video: video.id }).then((r) => alive && setPosts(r.posts)).catch(() => alive && setPosts([]));
    return () => {
      alive = false;
    };
  }, [video.id, statusKey]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("[role=dialog]") && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  const ratio = aspectLabel(video.width, video.height);
  const download = url ? `${url}${url.includes("?") ? "&" : "?"}download=` : null;
  const portrait = !!video.width && !!video.height && video.height > video.width;

  async function saveTags(tags: string[]) {
    try {
      await api.updateVideo(video.id, { tags: tags.slice(0, 20) });
      await onChanged();
    } catch (e) {
      await dialog.alert({ title: "Không lưu được thẻ", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  const facts: [string, string][] = [
    ["Ngày tải lên", vnDateTime(video.createdAt)],
    ["Dung lượng", fmtSize(video.sizeBytes) || "—"],
    ["Độ phân giải", video.width && video.height ? `${video.width} × ${video.height}` : "—"],
    ...(isImage
      ? ([["Tỉ lệ khung hình", ratio ?? "—"]] as [string, string][])
      : ([
          ["Thời lượng", fmtDuration(video.durationSec) || "—"],
          ["Tỉ lệ khung hình", ratio ?? "—"],
          ["Loại video", KIND_LABEL[videoKind(video)]],
        ] as [string, string][])),
  ];

  return (
    <aside className={s.panel} aria-label={isImage ? "Chi tiết ảnh" : "Chi tiết video"}>
      <div className={s.panelHead}>
        <span className={s.panelLabel}>{isImage ? "Chi tiết ảnh" : "Chi tiết video"}</span>
        <div className={s.panelTools}>
          {download && (
            <a className={s.iconBtn} href={download} title="Tải về" aria-label="Tải về">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 4v12" /><path d="m7 11 5 5 5-5" /><path d="M4 20h16" /></svg>
            </a>
          )}
          <button className={s.iconBtn} onClick={onRename} title="Đổi tên" aria-label="Đổi tên">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>
          </button>
          <button className={s.iconBtn} onClick={onClose} title="Đóng" aria-label="Đóng">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      </div>
      <div className={s.player} data-portrait={portrait}>
        {isImage ? (
          url || video.thumbnailUrl ? <img className={s.thumbImg} src={url ?? video.thumbnailUrl ?? undefined} alt="" /> : <span className={s.noThumb}>🖼</span>
        ) : playing && url ? (
          <video ref={player} onLoadedMetadata={(e) => { if (startAt.current) e.currentTarget.currentTime = startAt.current; }} src={url} poster={video.thumbnailUrl ?? undefined} controls autoPlay playsInline />
        ) : (
          <>
            {video.thumbnailUrl && <img className={s.thumbBg} src={video.thumbnailUrl} alt="" aria-hidden />}
            {video.thumbnailUrl ? <img className={s.thumbImg} src={video.thumbnailUrl} alt="" /> : <span className={s.noThumb}>▶</span>}
            <button className={s.play} onClick={() => setPlaying(true)} disabled={!url} aria-label="Phát video" />
            {video.durationSec !== null && <span className={s.dur}>{fmtDuration(video.durationSec)}</span>}
          </>
        )}
      </div>
      <div className={s.panelBody}>
        <h2 className={s.panelTitle} data-i18n-skip>{video.title || "(chưa đặt tên)"}</h2>
        <div className={s.cardRow}>
          <PlatformRow video={video} size={16} />
          <StateChip state={videoState(video)} />
        </div>

        {!!hits?.length && (
          <>
            <h3 className={s.sec}>Khớp với từ khoá</h3>
            <div className={s.hits}>
              {hits.map((h, i) =>
                h.at === null ? (
                  <p key={i} className={s.hit}><b>Trong hình</b> <span data-i18n-skip>{h.text}</span></p>
                ) : (
                  <button key={i} className={s.hit} disabled={!url} onClick={() => playFrom(h.at!)} title="Phát từ câu này"><b data-i18n-skip>{`▶ ${fmtDuration(Math.floor(h.at))}`}</b> <span data-i18n-skip>{h.text}</span></button>
                ),
              )}
            </div>
          </>
        )}

        {!isImage && (video.durationSec ?? 0) >= MIN_SOURCE_SEC && (
          <>
            <button className={s.primaryBtn} style={{ flex: "none", width: "100%", padding: "10px 14px", marginTop: 12 }} disabled={video.analysisStatus !== "done"} onClick={() => setRepurpose(true)}>✂ Tách thành nhiều Short (AI chọn đoạn hay)</button>
            {video.analysisStatus !== "done" && <p className={s.faint} style={{ margin: "6px 0 0" }}>Bấm "AI xem và nghe video" bên dưới trước để AI đọc lời thoại.</p>}
            {freePlan && <p className={s.faint} style={{ margin: "6px 0 0" }}>{`Gói Miễn phí được tách thử ${PLAN_LIMITS.free.repurposeTrial} video.`}</p>}
            {repurpose && <RepurposeDialog video={video} onClose={() => setRepurpose(false)} onDone={() => void onChanged()} />}
          </>
        )}

        <dl className={s.facts}>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>

        <h3 className={s.sec}>Nền tảng</h3>
        <div className={s.platforms}>
          {posts === null ? (
            <span className={s.faint}>Đang tải…</span>
          ) : (
            platformsFor(video.kind ?? "video").map((p) => {
              const post = posts.find((x) => x.platform === p);
              const label = PLATFORM_NAME[p];
              const when = !post ? "Chưa đăng" : post.status === "published" ? `Đã đăng ${short(post.publishedAt)}` : post.status === "scheduled" ? (isPlatformScheduled(post) ? `Đã hẹn ${short(post.scheduledAt)}` : `Lịch ${short(post.scheduledAt)}`) : STATUS_LABEL[post.status];
              const views = post?.stats?.views;
              return (
                <div key={p} className={s.pf} data-s={post?.status ?? "none"}>
                  <PlatformIcon platform={p} size={15} />
                  <span className={s.pfName}>{label}</span>
                  <span className={s.pfWhen}>{when}</span>
                  {views !== undefined && <span className={s.pfViews}>{`${fmtViews(views)} xem`}</span>}
                  {post?.remoteUrl && (
                    <a href={post.remoteUrl} target="_blank" rel="noreferrer" className={s.pfLink} title="Xem bài" aria-label="Xem bài">↗</a>
                  )}
                </div>
              );
            })
          )}
        </div>

        {posts?.filter((p) => p.platform === "youtube" && p.remoteUrl).map((p) => <StudioChecklist key={p.id} post={p} video={video} />)}

        <h3 className={s.sec}>Thẻ</h3>
        <TagPicker video={video} onSave={saveTags} onTag={onTag} />

        {video.note && (
          <>
            <h3 className={s.sec}>Ghi chú</h3>
            <p className={s.note} data-i18n-skip>{video.note}</p>
          </>
        )}

        {!isImage && <AnalysisPanel video={video} onChanged={onChanged} />}
      </div>
      <div className={s.panelFoot}>
        {onEdit && <button className={s.dangerBtn} style={{ color: "inherit" }} onClick={onEdit} title="Sửa ảnh" aria-label="Sửa ảnh">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 3v12a3 3 0 0 0 3 3h12" /><path d="M3 6h12a3 3 0 0 1 3 3v12" /></svg>
        </button>}
        <button className={s.primaryBtn} onClick={onCompose}>Soạn bài đăng</button>
        <button className={s.dangerBtn} onClick={onDelete} title={isImage ? "Xoá ảnh" : "Xoá video"} aria-label={isImage ? "Xoá ảnh" : "Xoá video"}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13" /><path d="M9 7V4h6v3" /></svg>
        </button>
      </div>
    </aside>
  );
}
