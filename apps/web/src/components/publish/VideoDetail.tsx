"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { PLATFORMS, PLATFORM_LABEL, STATUS_LABEL, isPlatformScheduled, type PostItem, type VideoItem } from "@/lib/publish/types";
import { aspectLabel, paletteOf, printSize } from "@/lib/publish/library";
import { vnDateTime } from "@/lib/format/vn-time";
import { AnalysisPanel } from "./AnalysisPanel";
import { api } from "./api";
import { Print, fmtDuration, fmtSize } from "./Library";
import s from "./library.module.css";
import { PlatformIcon } from "./PlatformIcon";

const fmtViews = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(".", ",")}tr` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")}k` : String(n));
/** dd/mm HH:mm (giờ VN) cho dòng nền tảng. */
const short = (iso: string | null) => (iso ? vnDateTime(iso).replace(/\/\d{4}/, "") : "");

/** Tách màu chủ đạo từ ảnh bìa: ảnh thu nhỏ 40px trên canvas. Ảnh khác nguồn không cho đọc (CORS) thì trả rỗng. */
function usePalette(url: string | null): string[] {
  const [colors, setColors] = useState<string[]>([]);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const k = 40 / Math.max(img.naturalWidth, img.naturalHeight, 1);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const p = paletteOf(ctx.getImageData(0, 0, c.width, c.height).data, 6);
        if (alive) setColors(p);
      } catch {
        /* canvas bị chặn đọc: không hiện dải màu */
      }
    };
    img.src = url;
    return () => {
      alive = false;
    };
  }, [url]);
  return colors;
}

/**
 * Màn chi tiết một video: video lớn trong khung ảnh in (phát được) + thẻ giấy kẻ ô ghi thông số, dải màu chủ đạo,
 * trạng thái từng nền tảng và các nút thao tác; dải vài video kế tiếp ở dưới.
 */
export function VideoDetail({
  video,
  next,
  backLabel,
  onBack,
  onSelect,
  onCompose,
  onDelete,
  onRename,
  onChanged,
}: {
  video: VideoItem;
  next: VideoItem[];
  backLabel: string;
  onBack: () => void;
  onSelect: (id: string) => void;
  onCompose: () => void;
  onDelete: () => void;
  onRename: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [posts, setPosts] = useState<PostItem[] | null>(null);
  const palette = usePalette(video.thumbnailUrl);

  useEffect(() => {
    let alive = true;
    api.videoUrl(video.id).then((r) => alive && setUrl(r.url)).catch(() => undefined);
    api.posts({ video: video.id }).then((r) => alive && setPosts(r.posts)).catch(() => alive && setPosts([]));
    return () => {
      alive = false;
    };
  }, [video.id]);

  const { w, h } = printSize(video.width, video.height, 520);
  const scale = Math.min(1, 340 / w);
  const size = { width: Math.round(w * scale), height: Math.round(h * scale), aspectRatio: `${w} / ${h}` };
  const ratio = aspectLabel(video.width, video.height);
  const download = url ? `${url}${url.includes("?") ? "&" : "?"}download=` : null;
  const facts = [fmtDuration(video.durationSec), fmtSize(video.sizeBytes)].filter(Boolean).join(" · ");

  return (
    <div className={s.detail}>
      <button className={s.back} onClick={onBack}>← {backLabel}</button>
      <div className={s.stage}>
        <div className={s.big} style={{ viewTransitionName: `p-${video.id}` } as CSSProperties}>
          <div className={s.bigImg} style={size}>
            {playing && url ? (
              <video src={url} poster={video.thumbnailUrl ?? undefined} controls autoPlay playsInline />
            ) : (
              <>
                {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" /> : <span className={s.noThumb}>▶</span>}
                <button className={s.play} onClick={() => setPlaying(true)} disabled={!url} aria-label="Phát video" />
              </>
            )}
          </div>
        </div>
        <div className={s.side}>
          <div className={s.card}>
            <p className={s.cardTitle}>
              <span data-i18n-skip>{video.title || "(chưa đặt tên)"}</span>
              <button className={s.titleEdit} onClick={onRename} title="Đổi tên video" aria-label="Đổi tên video">✎</button>
            </p>
            <div className={s.rule} aria-hidden>------------------</div>
            <p>
              {video.width && video.height ? `${video.width}×${video.height}${ratio ? ` · ${ratio}` : ""}` : "Chưa rõ kích thước"}
              {facts && (
                <>
                  <br />
                  {facts}
                </>
              )}
            </p>
            <p>{`Tải lên ${vnDateTime(video.createdAt)}`}</p>
            {palette.length > 0 && (
              <div className={s.swatches} title="Màu chủ đạo của ảnh bìa">
                {palette.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </div>
            )}
            <div className={s.platforms}>
              {posts === null ? (
                <span className={s.faint}>Đang tải…</span>
              ) : (
                PLATFORMS.map((p) => {
                  const post = posts.find((x) => x.platform === p);
                  const label = PLATFORM_LABEL[p].split(" ")[0];
                  if (!post) return (
                    <div key={p} className={s.pf} data-s="none">
                      <span className={s.pfName}><PlatformIcon platform={p} size={13} className={s.pfIcon} />{label}</span>
                      <span>Chưa đăng</span>
                    </div>
                  );
                  const when = post.status === "published" ? short(post.publishedAt) : post.status === "scheduled" ? isPlatformScheduled(post) ? `đã hẹn ${short(post.scheduledAt)}` : `lịch ${short(post.scheduledAt)}` : STATUS_LABEL[post.status];
                  const views = post.stats?.views;
                  return (
                    <div key={p} className={s.pf} data-s={post.status}>
                      <span className={s.pfName}><PlatformIcon platform={p} size={13} className={s.pfIcon} />{label}</span>
                      <span>{when}</span>
                      {views !== undefined && <span>{`${fmtViews(views)} xem`}</span>}
                      {post.remoteUrl && (
                        <a href={post.remoteUrl} target="_blank" rel="noreferrer" className={s.pfLink} title="Xem bài" aria-label="Xem bài">↗</a>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            {video.tags.length > 0 && (
              <p className={s.faint} data-i18n-skip>
                {video.tags.map((t) => `#${t}`).join(" ")}
              </p>
            )}
            {video.note && (
              <p className={s.note} data-i18n-skip>
                {video.note}
              </p>
            )}
            <AnalysisPanel video={video} onChanged={onChanged} />
            <div className={s.actions}>
              <button onClick={onCompose}>Soạn bài đăng</button>
              <button onClick={onRename}>Đổi tên</button>
              {download ? <a href={download}>Tải về</a> : <span className={s.faint}>Tải về</span>}
              <button className={s.danger} onClick={onDelete}>Xoá video</button>
            </div>
          </div>
          {next.length > 0 && (
            <div className={s.next}>
              {next.map((v) => (
                <button key={v.id} onClick={() => onSelect(v.id)} title={v.title} className={s.nextItem}>
                  <Print video={v} long={96} name />
                </button>
              ))}
              <span className={s.faint}>tiếp theo →</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
