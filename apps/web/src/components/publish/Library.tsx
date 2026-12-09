"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MAX_VIDEO_BYTES } from "@/lib/limits";
import { PLATFORMS, PLATFORM_LABEL, type Platform, type VideoItem } from "@/lib/publish/types";
import { fold, matchesFilter, onPlatform, sortVideos, tagColor, timeAgo, videoKind, videoState, type LibraryFilter, type VideoKind, type LibrarySort, type LibraryState } from "@/lib/publish/library";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { analyzeVideo } from "@/lib/publish/analyze-client";
import { ApiError, api, uploadVideo } from "./api";
import { useAnalysisSettings } from "./use-analysis-settings";
import type { PublishData } from "./PublishView";
import { VideoDetail } from "./VideoDetail";
import { PlatformIcon } from "./PlatformIcon";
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
const PAGE_SIZE = 24;

export const fmtDuration = (sec: number | null) => (sec === null ? "" : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);
export const fmtSize = (b: number | null) =>
  b === null ? "" : b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${(b / 1024 / 1024).toFixed(1)} MB`;

export const STATE_LABEL: Record<LibraryState, string> = {
  uploading: "Đang tải lên",
  failed: "Cần xử lý",
  working: "Đang đăng",
  scheduled: "Đã lên lịch",
  published: "Đã đăng",
  draft: "Bản nháp",
  none: "Chưa đăng",
};

export function StateChip({ state }: { state: LibraryState }) {
  return (
    <span className={s.state} data-s={state}>
      <i aria-hidden />
      {STATE_LABEL[state]}
    </span>
  );
}

/** Logo các nền tảng của video: đã đăng thì đậm, có bài khác (nháp, hẹn giờ...) thì nhạt, chưa có bài thì mờ hẳn. */
export function PlatformRow({ video, size = 14 }: { video: VideoItem; size?: number }) {
  return (
    <span className={s.pfRow}>
      {PLATFORMS.map((p) => {
        const post = video.posts.find((x) => x.platform === p && x.status !== "canceled");
        return (
          <span key={p} className={s.pfMini} data-on={post ? (post.status === "published" ? "2" : "1") : "0"} title={PLATFORM_LABEL[p]}>
            <PlatformIcon platform={p} size={size} />
          </span>
        );
      })}
    </span>
  );
}

/** Ảnh bìa trong khung cố định: ảnh dọc hiện trọn trên nền mờ của chính nó, nên lưới thẳng hàng mà không cắt mất nội dung. */
export function Thumb({ video, className }: { video: VideoItem; className?: string }) {
  return (
    <div className={`${s.thumb} ${className ?? ""}`}>
      {video.thumbnailUrl ? (
        <>
          <img className={s.thumbBg} src={video.thumbnailUrl} alt="" aria-hidden loading="lazy" draggable={false} />
          <img className={s.thumbImg} src={video.thumbnailUrl} alt="" loading="lazy" draggable={false} />
        </>
      ) : (
        <span className={s.noThumb}>▶</span>
      )}
      {video.durationSec !== null && <span className={s.dur}>{fmtDuration(video.durationSec)}</span>}
      <KindBadge video={video} />
    </div>
  );
}

export const KIND_LABEL: Record<VideoKind, string> = { short: "Short", long: "Video dài" };

/** Nhãn Short / Video dài (tự nhận diện theo thời lượng + khung hình) ở góc ảnh bìa. */
export function KindBadge({ video }: { video: VideoItem }) {
  const k = videoKind(video);
  return <span className={s.kind} data-k={k}>{KIND_LABEL[k]}</span>;
}

const FILTERS: [LibraryFilter, string][] = [
  ["all", "Tất cả"],
  ["unposted", "Chưa đăng"],
  ["scheduled", "Đã lên lịch"],
  ["published", "Đã đăng"],
  ["failed", "Cần xử lý"],
];

const SORTS: [LibrarySort, string][] = [
  ["new", "Mới nhất"],
  ["old", "Cũ nhất"],
  ["name", "Tên A–Z"],
  ["size", "Dung lượng lớn nhất"],
];

/** Menu "…" trên thẻ video. */
function CardMenu({ items }: { items: { label: string; danger?: boolean; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className={s.menuWrap} ref={ref} data-open={open}>
      <button type="button" className={s.more} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Thao tác khác" title="Thao tác khác">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {open && (
        <div className={s.menu} role="menu">
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" className={it.danger ? s.menuDanger : undefined} onClick={() => { setOpen(false); it.run(); }}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const metaOf = (v: VideoItem) => [timeAgo(v.createdAt), fmtSize(v.sizeBytes)].filter(Boolean).join(" · ");

/**
 * Thư viện video: thanh trạng thái dạng viên thuốc, bộ lọc thẻ/nền tảng/sắp xếp, lưới thẻ (hoặc danh sách), phân trang và bảng
 * chi tiết bên phải khi chọn một video. Thẻ chọn ở thanh bên đi qua `?tag=`. Kéo thả video vào bất kỳ đâu để tải lên.
 */
export function Library({ data, onOpen, onGoAccounts }: { data: PublishData; onOpen: (id: string) => void; onGoAccounts: () => void }) {
  const dialog = useDialog();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const analysis = useAnalysisSettings();
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const tag = params.get("tag") ?? "";
  const [platform, setPlatform] = useState<"" | Platform>("");
  const [kind, setKind] = useState<"" | VideoKind>("");
  const [sort, setSort] = useState<LibrarySort>("new");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<string | null>(null);

  const setTag = (t: string) => {
    const next = new URLSearchParams(params.toString());
    if (t) next.set("tag", t);
    else next.delete("tag");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };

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
    setUploads((u) => [...u, { key: `ai-${key}`, name: file.name, pct: 100, stage: "AI đang xem và nghe video…" }]);
    try {
      const r = await analyzeVideo(videoId, file, language);
      setUploads((u) => u.filter((x) => x.key !== `ai-${key}`));
      if (r.status === "no_speech") setUploads((u) => [...u, { key: `ai-${key}`, name: file.name, pct: 100, error: "AI chưa nghe được lời thoại hay xem được hình của video này.", warn: true }]);
    } catch (e) {
      setUploads((u) => u.map((x) => (x.key === `ai-${key}` ? { ...x, stage: undefined, error: e instanceof ApiError ? e.message : "AI chưa đọc được video.", warn: true } : x)));
    }
    await data.reload();
  }

  const all = useMemo(() => data.videos ?? [], [data.videos]);
  const tags = useMemo(() => [...new Set(all.flatMap((v) => v.tags))].sort((a, b) => a.localeCompare(b, "vi")), [all]);
  const searched = useMemo(() => {
    const needle = fold(q);
    return all.filter((v) => (!tag || v.tags.includes(tag)) && onPlatform(v, platform) && (!kind || videoKind(v) === kind) && (!needle || fold(v.title).includes(needle) || v.tags.some((t) => fold(t).includes(needle))));
  }, [all, tag, platform, kind, q]);
  // Số video mỗi loại, theo các bộ lọc khác (thẻ, nền tảng, trạng thái, tìm kiếm) để con số khớp với lưới.
  const kindCounts = useMemo(() => {
    const needle = fold(q);
    const base = all.filter((v) => (!tag || v.tags.includes(tag)) && onPlatform(v, platform) && matchesFilter(v, filter) && (!needle || fold(v.title).includes(needle) || v.tags.some((t) => fold(t).includes(needle))));
    const short = base.filter((v) => videoKind(v) === "short").length;
    return { "": base.length, short, long: base.length - short };
  }, [all, tag, platform, filter, q]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k]) => [k, searched.filter((v) => matchesFilter(v, k)).length])) as Record<LibraryFilter, number>, [searched]);
  const shown = useMemo(() => sortVideos(searched.filter((v) => matchesFilter(v, filter)), sort), [searched, filter, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const at = Math.min(page, pages - 1);
  const pageItems = shown.slice(at * PAGE_SIZE, at * PAGE_SIZE + PAGE_SIZE);
  useEffect(() => setPage(0), [filter, tag, platform, kind, sort, q]);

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

  const menuFor = (v: VideoItem) => [
    { label: "Soạn bài đăng", run: () => onOpen(v.id) },
    { label: "Đổi tên", run: () => void rename(v) },
    { label: "Xoá video", danger: true, run: () => void remove(v) },
  ];

  let grid: ReactNode;
  if (data.videos === null) grid = <Spinner />;
  else if (all.length === 0)
    grid = (
      <button className={s.emptyDrop} onClick={() => input.current?.click()}>
        <span className={s.emptyIcon} aria-hidden>+</span>
        <b>Thả video đầu tiên vào đây</b>
        <span>{`MP4, MOV, WebM · tối đa ${MAX_VIDEO_BYTES / 1024 / 1024} MB`}</span>
      </button>
    );
  else if (shown.length === 0) grid = <p className={s.empty}>Không có video nào khớp bộ lọc.</p>;
  else if (view === "list")
    grid = (
      <div className={s.list} role="list">
        {pageItems.map((v) => (
          <div key={v.id} role="listitem" className={s.listRow} data-on={v.id === detail}>
            <button className={s.listMain} onClick={() => setDetail(v.id)}>
              <Thumb video={v} className={s.listThumb} />
              <span className={s.listTitle} data-i18n-skip>{v.title || "(chưa đặt tên)"}</span>
              <StateChip state={videoState(v)} />
              <PlatformRow video={v} />
              <span className={s.listMeta}>{metaOf(v)}</span>
            </button>
            <CardMenu items={menuFor(v)} />
          </div>
        ))}
      </div>
    );
  else
    grid = (
      <div className={s.grid}>
        {pageItems.map((v) => (
          <div key={v.id} className={s.card} data-on={v.id === detail}>
            <button className={s.cardMain} onClick={() => setDetail(v.id)} aria-label={v.title}>
              <Thumb video={v} />
            </button>
            <CardMenu items={menuFor(v)} />
            <div className={s.cardBody}>
              <button className={s.cardTitle} onClick={() => setDetail(v.id)} data-i18n-skip title={v.title}>{v.title || "(chưa đặt tên)"}</button>
              <div className={s.cardRow}>
                <PlatformRow video={v} />
                <StateChip state={videoState(v)} />
              </div>
              {v.tags.length > 0 && (
                <div className={s.chips}>
                  {v.tags.slice(0, 2).map((t) => (
                    <button key={t} className={s.chip} style={{ "--c": tagColor(t) } as CSSProperties} onClick={() => setTag(t)} data-i18n-skip>{t}</button>
                  ))}
                  {v.tags.length > 2 && <span className={s.chipMore} data-i18n-skip>{`+${v.tags.length - 2}`}</span>}
                </div>
              )}
              <div className={s.cardMeta}>{metaOf(v)}</div>
            </div>
          </div>
        ))}
      </div>
    );

  return (
    <div className={s.lib} data-over={over} data-detail={current ? "1" : "0"} {...dropProps}>
      <input ref={input} type="file" accept={ACCEPT.join(",")} multiple hidden onChange={(e) => e.target.files && void addFiles(e.target.files)} />
      <div className={s.mainCol}>
        <div className={s.head}>
          <h1 className={s.h}>Thư viện video</h1>
          <div className={s.pills} role="tablist" aria-label="Lọc theo trạng thái">
            {FILTERS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={filter === k} className={s.pill} onClick={() => setFilter(k)}>
                {label} <span className={s.count}>{`(${counts[k]})`}</span>
              </button>
            ))}
          </div>
          <span className={s.spacer} />
          <button className={s.upload} onClick={() => input.current?.click()}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
            Tải video lên
          </button>
        </div>
        {data.accounts.length === 0 && (
          <p className={s.hint}>
            Chưa kết nối tài khoản nào để đăng.{" "}
            <button className={s.textBtn} onClick={onGoAccounts}>Kết nối Facebook, YouTube, TikTok</button>
          </p>
        )}
        <div className={s.tools}>
          <label className={s.select}>
            <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Thẻ">
              <option value="">Tất cả thẻ</option>
              {tags.map((t) => <option key={t} value={t} data-i18n-skip>{`#${t}`}</option>)}
            </select>
          </label>
          <label className={s.select}>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as "" | Platform)} aria-label="Nền tảng">
              <option value="">Tất cả nền tảng</option>
              {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
            </select>
          </label>
<div className={s.seg} role="group" aria-label="Độ dài video" title="Tự nhận diện: dọc hoặc vuông và không quá 3 phút là Short">
            {([["", "Mọi độ dài"], ["short", "Short"], ["long", "Video dài"]] as const).map(([k, label]) => (
              <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {label} <span className={s.count}>{`(${kindCounts[k]})`}</span>
              </button>
            ))}
          </div>
          <label className={s.select}>
            <select value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)} aria-label="Sắp xếp">
              {SORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <div className={s.searchWrap}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input className={s.search} placeholder="Tìm video hoặc thẻ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm video hoặc thẻ" />
          </div>
          <span className={s.spacer} />
          <div className={s.viewToggle} role="group" aria-label="Kiểu xem">
            <button aria-pressed={view === "grid"} onClick={() => setView("grid")} title="Xem dạng lưới" aria-label="Xem dạng lưới">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>
            </button>
            <button aria-pressed={view === "list"} onClick={() => setView("list")} title="Xem dạng danh sách" aria-label="Xem dạng danh sách">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></svg>
            </button>
          </div>
        </div>
        {tag && (
          <div className={s.tagBar}>
            <span className={s.chip} style={{ "--c": tagColor(tag) } as CSSProperties} data-i18n-skip>{`#${tag}`}</span>
            <button className={s.textBtn} onClick={() => setTag("")}>Bỏ lọc thẻ</button>
          </div>
        )}
        {uploads.length > 0 && (
          <div className={s.uploads}>
            {uploads.map((u) => (
              <div key={u.key} className={s.uploadRow}>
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
        {grid}
        {pages > 1 && (
          <nav className={s.pager} aria-label="Trang">
            <button onClick={() => setPage(at - 1)} disabled={at === 0} aria-label="Trang trước">‹</button>
            {Array.from({ length: pages }, (_, i) => i)
              .filter((i) => i === 0 || i === pages - 1 || Math.abs(i - at) <= 1)
              .map((i, k, arr) => (
                <span key={i} className={s.pagerGroup}>
                  {k > 0 && i - arr[k - 1]! > 1 && <span className={s.gap}>…</span>}
                  <button aria-current={i === at ? "page" : undefined} onClick={() => setPage(i)}>{i + 1}</button>
                </span>
              ))}
            <button onClick={() => setPage(at + 1)} disabled={at >= pages - 1} aria-label="Trang sau">›</button>
          </nav>
        )}
      </div>
      {current && (
        <VideoDetail
          key={current.id}
          video={current}
          onClose={() => setDetail(null)}
          onCompose={() => onOpen(current.id)}
          onDelete={() => void remove(current)}
          onRename={() => void rename(current)}
          onTag={setTag}
          onChanged={data.reload}
        />
      )}
      {over && <div className={s.overlay}>Thả để tải video lên</div>}
    </div>
  );
}
