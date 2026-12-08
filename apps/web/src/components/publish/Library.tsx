"use client";

import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { MAX_VIDEO_BYTES } from "@/lib/limits";
import type { VideoItem } from "@/lib/publish/types";
import { fold, groupLibrary, matchesFilter, printSize, publishedCount, videoState, type LibraryFilter, type LibraryState } from "@/lib/publish/library";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { analyzeVideo } from "@/lib/publish/analyze-client";
import { ApiError, api, uploadVideo } from "./api";
import { useAnalysisSettings } from "./use-analysis-settings";
import type { PublishData } from "./PublishView";
import { VideoDetail } from "./VideoDetail";
import s from "./library.module.css";

interface Upload {
  key: string;
  name: string;
  pct: number;
  error?: string;
  /** Đang ở bước AI đọc video (sau khi tải lên xong): hiện chữ thay thanh tiến độ. */
  stage?: string;
  /** Lỗi không nghiêm trọng của bước AI: video đã tải lên bình thường. */
  warn?: boolean;
}

const ACCEPT = ["video/mp4", "video/quicktime", "video/webm"];
const PRINT_LONG = 150;

export const fmtDuration = (sec: number | null) => (sec === null ? "" : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);
export const fmtSize = (b: number | null) =>
  b === null ? "" : b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${(b / 1024 / 1024).toFixed(1)} MB`;

/** Chuyển cảnh kiểu "ảnh bay ra" bằng View Transitions; trình duyệt không hỗ trợ hoặc người dùng giảm chuyển động thì đổi ngay. */
export function withTransition(fn: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduce) fn();
  else doc.startViewTransition(() => flushSync(fn));
}

/** Một ảnh in viền trắng giữ đúng tỉ lệ khung hình của video. */
export function Print({ video, long, name, badge = true, style }: { video: VideoItem; long: number; name?: boolean; badge?: boolean; style?: CSSProperties }) {
  const { w, h } = printSize(video.width, video.height, long);
  return (
    <div className={s.print} style={{ ...style, viewTransitionName: name ? `p-${video.id}` : undefined } as CSSProperties}>
      <div className={s.img} style={{ width: w, height: h }}>
        {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" loading="lazy" draggable={false} /> : <span className={s.noThumb}>▶</span>}
        {badge && video.durationSec !== null && <span className={s.dur}>{fmtDuration(video.durationSec)}</span>}
      </div>
    </div>
  );
}

export function StateDot({ state }: { state: LibraryState }) {
  return <span className={s.sdot} data-s={state} aria-hidden />;
}

function stateNote(v: VideoItem): string {
  const st = videoState(v);
  if (st === "uploading") return "Đang tải lên";
  if (st === "failed") return "Có lỗi khi đăng";
  if (st === "working") return "Đang đăng";
  if (st === "scheduled") return "Có lịch đăng";
  if (st === "published") {
    const n = publishedCount(v);
    return `Đã đăng ${n} nền tảng`;
  }
  if (st === "draft") return "Bản nháp";
  return "Chưa đăng";
}

/** Trạng thái chung của một chồng: chồng có video lỗi thì báo lỗi trước. */
function stackState(videos: VideoItem[]): LibraryState {
  const all = videos.map(videoState);
  for (const k of ["failed", "working", "scheduled", "published", "draft"] as const) if (all.includes(k)) return k;
  return "none";
}

const FILTERS: [LibraryFilter, string][] = [
  ["all", "Tất cả"],
  ["unposted", "Chưa đăng"],
  ["scheduled", "Đã lên lịch"],
  ["published", "Đã đăng"],
  ["failed", "Cần xử lý"],
];

/**
 * Thư viện video kiểu "bộ sưu tập ảnh in": mỗi video là một ảnh in viền trắng đúng tỉ lệ, video cùng thẻ đầu gom thành chồng,
 * bấm một ảnh mở màn chi tiết (video lớn + thẻ giấy ghi thông số). Kéo thả video vào bất kỳ đâu để tải lên.
 */
export function Library({ data, onOpen, onGoAccounts }: { data: PublishData; onOpen: (id: string) => void; onGoAccounts: () => void }) {
  const dialog = useDialog();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const analysis = useAnalysisSettings();
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [tag, setTag] = useState("");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<string | null>(null);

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
        const videoId = await uploadVideo(file, (pct) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))));
        setUploads((u) => u.filter((x) => x.key !== key));
        await data.reload();
        if (analysis.auto && analysis.hasKey) void autoAnalyze(videoId, file, key, analysis.language);
      } catch (e) {
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: e instanceof ApiError ? e.message : "Tải lên thất bại." } : x)));
      }
    }
  }

  /** AI đọc video ngay sau khi tải lên (chạy nền, không chặn tải video tiếp theo). Lỗi chỉ báo, video vẫn nằm trong thư viện. */
  async function autoAnalyze(videoId: string, file: File, key: string, language: "auto" | "vi" | "en") {
    setUploads((u) => [...u, { key: `ai-${key}`, name: file.name, pct: 100, stage: "AI đang đọc lời thoại…" }]);
    try {
      const r = await analyzeVideo(videoId, file, language);
      setUploads((u) => u.filter((x) => x.key !== `ai-${key}`));
      if (r.status === "no_speech") setUploads((u) => [...u, { key: `ai-${key}`, name: file.name, pct: 100, error: "Video không có lời thoại nên AI chưa có gì để đọc.", warn: true }]);
    } catch (e) {
      setUploads((u) => u.map((x) => (x.key === `ai-${key}` ? { ...x, stage: undefined, error: e instanceof ApiError ? e.message : "AI chưa đọc được video.", warn: true } : x)));
    }
    await data.reload();
  }

  const all = useMemo(() => data.videos ?? [], [data.videos]);
  const searched = useMemo(() => {
    const needle = fold(q);
    return all.filter((v) => (!tag || v.tags.includes(tag)) && (!needle || fold(v.title).includes(needle) || v.tags.some((t) => fold(t).includes(needle))));
  }, [all, tag, q]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k]) => [k, searched.filter((v) => matchesFilter(v, k)).length])) as Record<LibraryFilter, number>, [searched]);
  const shown = useMemo(() => searched.filter((v) => matchesFilter(v, filter)), [searched, filter]);
  // Chỉ gom chồng ở chế độ xem chung (không lọc thẻ, không tìm kiếm) để kết quả tìm không bị giấu trong chồng.
  const items = useMemo(() => (tag || q.trim() ? shown.map((video) => ({ kind: "video" as const, video })) : groupLibrary(shown)), [shown, tag, q]);
  const totalBytes = all.reduce((a, v) => a + (v.sizeBytes ?? 0), 0);

  const current = detail ? all.find((v) => v.id === detail) ?? null : null;

  /** Đổi tên video trong thư viện (chỉ tên trong Cerno; bài đã đăng/đã hẹn trên nền tảng giữ tiêu đề riêng của bài). */
  async function rename(v: VideoItem) {
    const title = await dialog.prompt({
      title: "Đổi tên video",
      label: "Tên video",
      defaultValue: v.title,
      maxLength: 200,
      validate: (x) => (x.trim() ? null : "Hãy nhập tên"),
    });
    if (title === null || title.trim() === v.title) return;
    try {
      await api.updateVideo(v.id, { title: title.trim() });
      await data.reload();
    } catch (e) {
      await dialog.alert({ title: "Không đổi được tên", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  async function remove(v: VideoItem) {
    const ok = await dialog.confirm({
      title: "Xoá video này?",
      message: `Xoá "${v.title}" khỏi thư viện Cerno, kèm các bài nháp và lịch hẹn của nó. Bài đã đăng trên Facebook, YouTube, TikTok KHÔNG bị gỡ.`,
      confirmText: "Xoá video",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteVideo(v.id);
      setDetail(null);
      await data.reload();
    } catch (e) {
      await dialog.alert({ title: "Không xoá được", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
    },
  };

  let body: ReactNode;
  if (current) {
    const idx = shown.findIndex((v) => v.id === current.id);
    const pool = idx >= 0 ? shown : all;
    const at = pool.findIndex((v) => v.id === current.id);
    const next = [...pool.slice(at + 1), ...pool.slice(0, at)].slice(0, 4);
    body = (
      <VideoDetail
        key={current.id}
        video={current}
        next={next}
        backLabel={`${all.length} video`}
        onBack={() => withTransition(() => setDetail(null))}
        onSelect={(id) => withTransition(() => setDetail(id))}
        onCompose={() => onOpen(current.id)}
        onDelete={() => void remove(current)}
        onRename={() => void rename(current)}
        onChanged={data.reload}
      />
    );
  } else {
    body = (
      <>
        <div className={s.head}>
          <h2 className={s.h}>Thư viện video</h2>
          <span className={s.meta}>
            {all.length} video{totalBytes > 0 ? ` · ${fmtSize(totalBytes)}` : ""}
          </span>
          <span className={s.spacer} />
          <input className={s.search} placeholder="Tìm video hoặc thẻ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm video hoặc thẻ" />
          <button className={s.add} onClick={() => input.current?.click()}>+ Thêm video</button>
        </div>
        {data.accounts.length === 0 && (
          <p className={s.hint}>
            Chưa kết nối tài khoản nào để đăng.{" "}
            <button className={s.textBtn} onClick={onGoAccounts}>Kết nối Facebook, YouTube, TikTok</button>
          </p>
        )}
        <div className={s.filters} role="tablist" aria-label="Lọc theo trạng thái">
          {tag && (
            <button className={s.backTag} onClick={() => withTransition(() => setTag(""))}>
              ← Tất cả video <span className={s.tagName} data-i18n-skip>#{tag}</span>
            </button>
          )}
          {FILTERS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={s.filter} onClick={() => setFilter(k)}>
              {label} <span className={s.count}>{counts[k]}</span>
            </button>
          ))}
        </div>
        {uploads.length > 0 && (
          <div className={s.uploads}>
            {uploads.map((u) => (
              <div key={u.key} className={s.upload}>
                <span className={s.upName} data-i18n-skip>{u.name}</span>
                {u.stage ? (
                  <span className={s.pct}><Spinner size={12} inline />{u.stage}</span>
                ) : u.error ? (
                  <>
                    <span className={u.warn ? s.pct : s.err}>{u.error}</span>
                    <button className={s.textBtn} onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>Đóng</button>
                  </>
                ) : (
                  <>
                    <span className={s.track}>
                      <i style={{ width: `${u.pct}%` }} />
                    </span>
                    <span className={s.pct}>{u.pct}%</span>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        {data.videos === null ? (
          <Spinner />
        ) : (
          <>
            {shown.length === 0 && all.length > 0 && <p className={s.empty}>Không có video nào khớp bộ lọc.</p>}
            <div className={s.grid}>
              {items.map((it) =>
                it.kind === "stack" ? (
                  <button key={`t-${it.tag}`} className={s.item} onClick={() => withTransition(() => setTag(it.tag))} title={`Mở chồng #${it.tag}`}>
                    <div className={s.box}>
                      <div className={s.stack}>
                        {it.videos[2] && <Print video={it.videos[2]} long={PRINT_LONG} badge={false} style={{ position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%) rotate(-7deg) translate(-12px,-2px)" }} />}
                        {it.videos[1] && <Print video={it.videos[1]} long={PRINT_LONG} badge={false} style={{ position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%) rotate(5deg) translate(10px,-4px)" }} />}
                        <Print video={it.videos[0]!} long={PRINT_LONG} badge={false} style={{ position: "relative" }} />
                        <span className={s.stackCount}>{it.videos.length}</span>
                      </div>
                    </div>
                    <div className={s.cap} data-i18n-skip>#{it.tag}</div>
                    <div className={s.sub}>
                      <StateDot state={stackState(it.videos)} />
                      {`${it.videos.length} video`}
                    </div>
                  </button>
                ) : (
                  <div key={it.video.id} className={s.itemWrap}>
                    <button className={s.item} onClick={() => withTransition(() => setDetail(it.video.id))}>
                      <div className={s.box}>
                        <Print video={it.video} long={PRINT_LONG} name />
                      </div>
                      <div className={s.cap} data-i18n-skip>{it.video.title || "(chưa đặt tên)"}</div>
                      <div className={s.sub}>
                        <StateDot state={videoState(it.video)} />
                        {stateNote(it.video)}
                      </div>
                    </button>
                    <button className={s.renameBtn} onClick={() => void rename(it.video)} title="Đổi tên video" aria-label="Đổi tên video">✎</button>
                  </div>
                ),
              )}
              <button className={`${s.item} ${s.drop}`} onClick={() => input.current?.click()}>
                <div className={s.box}>
                  <div className={s.dropPrint}>+</div>
                </div>
                <div className={s.cap}>{all.length === 0 ? "Thả video đầu tiên vào đây" : "Thả video vào đây"}</div>
                <div className={s.sub}>{`MP4, MOV, WebM · tối đa ${MAX_VIDEO_BYTES / 1024 / 1024} MB`}</div>
              </button>
            </div>
          </>
        )}
      </>
    );
  }

  return (
    <div className={s.lib} data-over={over} {...dropProps}>
      <input ref={input} type="file" accept={ACCEPT.join(",")} multiple hidden onChange={(e) => e.target.files && void addFiles(e.target.files)} />
      {body}
      {over && <div className={s.overlay}>Thả để tải video lên</div>}
    </div>
  );
}
