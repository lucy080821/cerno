"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MAX_VIDEO_BYTES } from "@/lib/limits";
import { platformLabel, platformsFor, type MediaKind, type Platform, type VideoItem } from "@/lib/publish/types";
import { downloadDriveFile, driveReady, pickDriveFiles } from "@/lib/google/picker-client";
import { IMAGE_ACCEPT, IMAGE_SOURCE_MAX, prepareImage } from "@/lib/publish/image-upload";
import { applyOrder, moveBefore, fold, matchesFilter, groupByPeriod, splitThisMonth, onPlatform, sortVideos, timeAgo, videoKind, videoState, type GroupBy, type LibraryFilter, type VideoKind, type LibrarySort, type LibraryState } from "@/lib/publish/library";
import { useDialog } from "@/components/ui/DialogProvider";
import { showPlanLimit } from "@/lib/upgrade";
import { Spinner } from "@/components/Spinner";
import { analyzeVideo } from "@/lib/publish/analyze-client";
import { ApiError, api, uploadImage, uploadVideo } from "./api";
import { ImageEditor } from "./ImageEditor";
import { VideoEditor } from "./VideoEditor";
import { hearingLabel, useAnalysisSettings } from "./use-analysis-settings";
import type { PublishData } from "./PublishView";
import { VideoDetail } from "./VideoDetail";
import { HoverPlay } from "./HoverPlay";
import { Pager } from "./Pager";
import { LibraryCustomize } from "./LibraryCustomize";
import { loadLibraryPrefs, saveLibraryPrefs, useLibraryPrefs } from "./library-store";
import { TOP_SLOTS, pickTop } from "@/lib/publish/library-prefs";
import { PlatformIcon } from "./PlatformIcon";
import { MAX_QUERY, MIN_QUERY, type SearchHit } from "@/lib/publish/search";
import { useTagColor } from "@/lib/publish/tag-colors";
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
  const kind = video.kind ?? "video";
  return (
    <span className={s.pfRow}>
      {platformsFor(kind).map((p) => {
        const post = video.posts.find((x) => x.platform === p && x.status !== "canceled");
        return (
          <span key={p} className={s.pfMini} data-on={post ? (post.status === "published" ? "2" : "1") : "0"} title={platformLabel(p, kind, video)}>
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
        <span className={s.noThumb}>{video.kind === "image" ? "🖼" : "▶"}</span>
      )}
      <HoverPlay video={video} />
      {video.kind !== "image" && video.durationSec !== null && <span className={s.dur}>{fmtDuration(video.durationSec)}</span>}
      {video.kind !== "image" && <KindBadge video={video} />}
    </div>
  );
}

/** Đầu thư viện video: video đang soạn dở + video vừa tải lên, bấm để mở màn soạn bài. */
function RecentActivity({ videos, chosen, onOpen }: { videos: VideoItem[]; chosen: string[]; onOpen: (id: string) => void }) {
  const newest = sortVideos(videos, "new");
  const draft = newest.find((v) => v.status === "ready" && ["none", "draft"].includes(videoState(v)));
  const auto = [...(draft ? [draft] : []), ...newest.filter((v) => v !== draft)].slice(0, TOP_SLOTS);
  const cards = pickTop(chosen, videos, auto).map(({ v, chosen: c }) => ({ v, label: c ? "Video nổi bật" : v === draft ? "Tiếp tục soạn bài" : "Mới tải lên" }));
  return (
    <section className={s.recent} aria-label="Hoạt động gần đây">
      <h2 className={s.recentH}>Hoạt động gần đây</h2>
      <div className={s.recentGrid}>
        {cards.map(({ v, label }) => (
          <button key={v.id} className={s.rCard} onClick={() => onOpen(v.id)}>
            {v.thumbnailUrl && (
              <>
                <img className={s.thumbBg} src={v.thumbnailUrl} alt="" aria-hidden draggable={false} />
                <img className={s.thumbImg} src={v.thumbnailUrl} alt="" draggable={false} />
              </>
            )}
            <HoverPlay video={v} />
            <span className={s.rShade} />
            <span className={s.rText}>
              <small>{label}</small>
              <b data-i18n-skip>{v.title}</b>
            </span>
            <span className={s.rPlay}>▶</span>
          </button>
        ))}
      </div>
    </section>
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
  ["manual", "Thứ tự của tôi"],
];

/** Câu đầu tiên khớp từ khoá, kèm giây của nó. */
function HitLine({ hits }: { hits?: SearchHit[] }) {
  const h = hits?.[0];
  if (!h) return null;
  return <span className={s.hit}>{h.at === null ? <b>Trong hình</b> : <b data-i18n-skip>{fmtDuration(Math.floor(h.at))}</b>} <span data-i18n-skip>{h.text}</span></span>;
}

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

/** Tỉ lệ khung của ô gallery so le: theo ảnh gốc, kẹp 9:16 đến 16:9 để không có ô quá cao/thấp. */
const tileRatio = (v: VideoItem) => (v.width && v.height ? Math.min(1.78, Math.max(0.56, v.width / v.height)) : 1.6);
/** "3 ngày trước · 16 MB": hai nút chữ riêng để bản dịch Anh khớp được từng phần ("{0} ngày trước"). */
const metaOf = (v: VideoItem) => {
  const parts = [timeAgo(v.createdAt), fmtSize(v.sizeBytes)].filter(Boolean);
  return parts.map((x, i) => <span key={i} data-i18n-skip={i > 0 || undefined}>{i > 0 ? ` · ${x}` : x}</span>);
};

/**
 * Thư viện video: thanh trạng thái dạng viên thuốc, bộ lọc thẻ/nền tảng/sắp xếp, lưới thẻ (hoặc danh sách), phân trang và bảng
 * chi tiết bên phải khi chọn một video. Thẻ chọn ở thanh bên đi qua `?tag=`. Kéo thả video vào bất kỳ đâu để tải lên.
 */
export function Library({ data, media = "video", onOpen, onGoAccounts }: { data: PublishData; media?: MediaKind; onOpen: (id: string) => void; onGoAccounts: () => void }) {
  const isImage = media === "image";
  const tagColor = useTagColor();
  const plats = platformsFor(media);
  const dialog = useDialog();
  const limitShown = useRef(false);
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
  const { prefs, open: customizing, setOpen: setCustomizing } = useLibraryPrefs();
  useEffect(loadLibraryPrefs, []);
  const view = prefs.layout === "list" ? "list" : "grid";
  const setView = (v: "grid" | "list") => void saveLibraryPrefs({ ...prefs, layout: v === "list" ? "list" : prefs.layout === "list" ? "grid" : prefs.layout });
  const groupKey = `cerno.library.group.${media}`;
  const [group, setGroupState] = useState<GroupBy>(() => { try { return (localStorage.getItem(groupKey) as GroupBy | null) ?? ""; } catch { return ""; } });
  const setGroup = (g: GroupBy) => { setGroupState(g); try { localStorage.setItem(groupKey, g); } catch { /* bỏ qua */ } };
  /** Thứ tự người dùng tự kéo (id), nhớ theo trình duyệt cho từng thư viện. */
  const orderKey = `cerno.library.order.${media}`;
  const [order, setOrder] = useState<string[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(orderKey) ?? "[]");
      setOrder(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
      if (localStorage.getItem(`${orderKey}.on`) === "1") setSort("manual");
    } catch {
      setOrder([]);
    }
  }, [orderKey]);
  const [q, setQ] = useState("");
  /** Chỗ khớp trong lời thoại và hình ảnh của từng mục (máy chủ tìm, chờ gõ xong 350ms). */
  const [hits, setHits] = useState<Record<string, SearchHit[]>>({});
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    setHits({});
    const text = q.trim();
    if (text.length < MIN_QUERY) return setSearching(false);
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      api.searchMedia(text)
        .then((r) => alive && setHits(r.hits))
        .catch(() => undefined) // vẫn còn kết quả theo tên và thẻ
        .finally(() => alive && setSearching(false));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [q]);
  const [page, setPage] = useState(0);
  const [showOlder, setShowOlder] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  /** Trình sửa ảnh đang mở: ảnh đã lưu hoặc file vừa chọn. */
  const [editing, setEditing] = useState<{ video: VideoItem } | { file: File } | null>(null);
  /** Video vừa chọn đang mở trong trình sửa nhanh (tải lên sau khi sửa hoặc bỏ qua). */
  const [editVideo, setEditVideo] = useState<File | null>(null);

  const setTag = (t: string) => {
    const next = new URLSearchParams(params.toString());
    if (t) next.set("tag", t);
    else next.delete("tag");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  async function addFiles(files: FileList | File[]) {
    if (isImage) return addImages(files);
    const list = Array.from(files);
    // Chọn đúng MỘT video hợp lệ: mở trình sửa nhanh trước (có nút bỏ qua để tải bản gốc).
    if (list.length === 1 && ACCEPT.includes(list[0]!.type) && list[0]!.size <= MAX_VIDEO_BYTES) {
      setEditVideo(list[0]!);
      return;
    }
    for (const file of list) await uploadOne(file);
  }

  /** Nhập từ Google Drive: trình duyệt tải từng file về rồi đi tiếp đường tải lên như file trên máy (không mở trình sửa). */
  async function addFromDrive() {
    let files;
    try {
      files = await pickDriveFiles(isImage ? IMAGE_ACCEPT : ACCEPT);
    } catch (e) {
      await dialog.alert({ title: "Chưa mở được Google Drive", message: e instanceof Error ? e.message : "Không tải được Google Picker" });
      return;
    }
    const max = isImage ? IMAGE_SOURCE_MAX : MAX_VIDEO_BYTES;
    for (const f of files) {
      const key = `drive-${f.id}-${Date.now()}`;
      const show = (patch: Partial<Upload>) => setUploads((u) => [...u.filter((x) => x.key !== key), { key, name: f.name, pct: 0, ...patch }]);
      if (f.sizeBytes > max) {
        show({ error: isImage ? `Ảnh lớn hơn ${IMAGE_SOURCE_MAX / 1024 / 1024} MB.` : `Video lớn hơn ${MAX_VIDEO_BYTES / 1024 / 1024 / 1024} GB.` });
        continue;
      }
      show({ stage: "Đang lấy từ Google Drive…" });
      try {
        const file = await downloadDriveFile(f, (pct) => show({ stage: `Đang lấy từ Google Drive… ${pct}%` }));
        setUploads((u) => u.filter((x) => x.key !== key));
        await (isImage ? addImages([file], false) : uploadOne(file));
      } catch (e) {
        show({ error: e instanceof Error ? e.message : "Không tải được file từ Google Drive, thử lại nhé." });
      }
    }
  }

  /** Chạm giới hạn dung lượng của gói: hiện hộp thoại nâng cấp (một lần mỗi đợt tải). */
  async function planLimitPrompt(e: unknown) {
    if (!(e instanceof ApiError) || e.body.code !== "plan_limit" || limitShown.current) return;
    limitShown.current = true;
    await showPlanLimit(dialog, e.message);
    limitShown.current = false;
  }

  /** Tải MỘT video lên thư viện (sau khi đã chọn có sửa hay không). */
  async function uploadOne(file: File) {
    const key = `${file.name}-${file.size}-${Date.now()}`;
    if (!ACCEPT.includes(file.type)) {
      setUploads((u) => [...u, { key, name: file.name, pct: 0, error: "Chỉ nhận video MP4, MOV hoặc WebM." }]);
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setUploads((u) => [...u, { key, name: file.name, pct: 0, error: `Video lớn hơn ${MAX_VIDEO_BYTES / 1024 / 1024 / 1024} GB.` }]);
      return;
    }
    setUploads((u) => [...u, { key, name: file.name, pct: 0 }]);
    try {
      const videoId = await uploadVideo(file, (pct) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))));
      setUploads((u) => u.filter((x) => x.key !== key));
      await data.reload();
      if (analysis.auto && analysis.hasKey) void autoAnalyze(videoId, file, key, analysis.language);
    } catch (e) {
      void planLimitPrompt(e);
      setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: e instanceof ApiError ? e.message : "Tải lên thất bại." } : x)));
    }
  }

  /** Ảnh: đổi sang JPEG vừa khung 1080p ở trình duyệt rồi tải lên. Chọn MỘT ảnh thì mở trình sửa trước. */
  async function addImages(files: FileList | File[], edit = true) {
    const list = Array.from(files);
    if (edit && list.length === 1 && list[0]!.size <= IMAGE_SOURCE_MAX && (IMAGE_ACCEPT.includes(list[0]!.type) || !list[0]!.type)) {
      setEditing({ file: list[0]! });
      return;
    }
    for (const file of list) {
      const key = `${file.name}-${file.size}-${Date.now()}`;
      if (file.type && !IMAGE_ACCEPT.includes(file.type)) {
        setUploads((u) => [...u, { key, name: file.name, pct: 0, error: "Chỉ nhận ảnh JPG, PNG, WebP, GIF, AVIF hoặc HEIC." }]);
        continue;
      }
      if (file.size > IMAGE_SOURCE_MAX) {
        setUploads((u) => [...u, { key, name: file.name, pct: 0, error: `Ảnh lớn hơn ${IMAGE_SOURCE_MAX / 1024 / 1024} MB.` }]);
        continue;
      }
      setUploads((u) => [...u, { key, name: file.name, pct: 0 }]);
      try {
        const img = await prepareImage(file);
        await uploadImage(img, file.name, (pct) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))));
        setUploads((u) => u.filter((x) => x.key !== key));
          await data.reload();
      } catch (e) {
        void planLimitPrompt(e);
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: e instanceof ApiError ? e.message : "Tải lên thất bại." } : x)));
      }
    }
  }

  /** AI đọc video ngay sau khi tải lên (chạy nền, không chặn tải video tiếp theo). Lỗi chỉ báo, video vẫn nằm trong thư viện. */
  async function autoAnalyze(videoId: string, file: File, key: string, language: "auto" | "vi" | "en") {
    setUploads((u) => [...u, { key: `ai-${key}`, name: file.name, pct: 100, stage: hearingLabel() }]);
    try {
      const r = await analyzeVideo(videoId, file, language, (d, n) => setUploads((u) => u.map((x) => (x.key === `ai-${key}` ? { ...x, stage: hearingLabel(d, n) } : x))));
      setUploads((u) => u.filter((x) => x.key !== `ai-${key}`));
      if (r.status === "no_speech") setUploads((u) => [...u, { key: `ai-${key}`, name: file.name, pct: 100, error: "AI chưa nghe được lời thoại hay xem được hình của video này.", warn: true }]);
    } catch (e) {
      setUploads((u) => u.map((x) => (x.key === `ai-${key}` ? { ...x, stage: undefined, error: e instanceof ApiError ? e.message : "AI chưa đọc được video.", warn: true } : x)));
    }
    await data.reload();
  }

  const all = useMemo(() => (data.videos ?? []).filter((v) => (v.kind ?? "video") === media), [data.videos, media]);
  const tags = useMemo(() => [...new Set(all.flatMap((v) => v.tags))].sort((a, b) => a.localeCompare(b, "vi")), [all]);
  const searched = useMemo(() => {
    const needle = fold(q);
    return all.filter((v) => (!tag || v.tags.includes(tag)) && onPlatform(v, platform) && (isImage || !kind || videoKind(v) === kind) && (!needle || fold(v.title).includes(needle) || v.tags.some((t) => fold(t).includes(needle)) || !!hits[v.id]));
  }, [all, tag, platform, kind, q, hits]);
  // Số video mỗi loại, theo các bộ lọc khác (thẻ, nền tảng, trạng thái, tìm kiếm) để con số khớp với lưới.
  const kindCounts = useMemo(() => {
    const needle = fold(q);
    const base = all.filter((v) => (!tag || v.tags.includes(tag)) && onPlatform(v, platform) && matchesFilter(v, filter) && (!needle || fold(v.title).includes(needle) || v.tags.some((t) => fold(t).includes(needle)) || !!hits[v.id]));
    const short = base.filter((v) => videoKind(v) === "short").length;
    return { "": base.length, short, long: base.length - short };
  }, [all, tag, platform, filter, q, hits]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k]) => [k, searched.filter((v) => matchesFilter(v, k)).length])) as Record<LibraryFilter, number>, [searched]);
  const shown = useMemo(() => sortVideos(searched.filter((v) => matchesFilter(v, filter)), sort, order), [searched, filter, sort, order]);
  // Nhóm theo tuần/tháng: sang tháng mới thì các tháng trước gập vào một mục. Đang lọc hay tìm thì hiện hết để không giấu kết quả.
  const foldOlder = (group === "week" || group === "month") && filter === "all" && !tag && !platform && !kind && !q.trim();
  const { current: thisMonth, older } = foldOlder ? splitThisMonth(shown) : { current: shown, older: [] };
  const oldIds = new Set(older.map((v) => v.id));
  const listed = showOlder ? [...thisMonth, ...older] : thisMonth;
  const pages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const at = Math.min(page, pages - 1);
  const pageItems = listed.slice(at * PAGE_SIZE, at * PAGE_SIZE + PAGE_SIZE);
  useEffect(() => setPage(0), [filter, tag, platform, kind, sort, q]);
  useEffect(() => setDetail(null), [media]);
  // Link từ chuông thông báo mở thẳng một mục (`?video=`).
  const linked = params.get("video");
  useEffect(() => { if (linked) setDetail(linked); }, [linked]);

  /** Thả `id` vào trước `before`: tính trên toàn thư viện (theo thứ tự đang thấy) nên lọc hay phân trang vẫn giữ đúng vị trí tương đối. */
  function dropCard(id: string, before: string | null) {
    setDragId(null);
    setDropOn(null);
    if (id === before) return;
    const base = (sort === "manual" ? applyOrder(all, order) : sortVideos(all, sort)).map((v) => v.id);
    const next = moveBefore(base, id, before);
    setOrder(next);
    setSort("manual");
    try {
      localStorage.setItem(orderKey, JSON.stringify(next));
      localStorage.setItem(`${orderKey}.on`, "1");
    } catch {
      /* trình duyệt chặn lưu: thứ tự chỉ giữ trong phiên */
    }
  }
  const dnd = (v: VideoItem) => ({
    draggable: true,
    "data-drag": dragId === v.id,
    "data-drop": dropOn === v.id && dragId !== v.id,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", v.id);
      setDragId(v.id);
    },
    onDragEnd: () => {
      setDragId(null);
      setDropOn(null);
    },
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      setDropOn(v.id);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (dragId) dropCard(dragId, v.id);
    },
  });

  const current = detail ? all.find((v) => v.id === detail) ?? null : null;

  /** Đổi tên video trong thư viện (chỉ tên trong Cerno; bài đã đăng/đã hẹn trên nền tảng giữ tiêu đề riêng của bài). */
  async function rename(v: VideoItem) {
    const title = await dialog.prompt({
      title: isImage ? "Đổi tên ảnh" : "Đổi tên video",
      label: isImage ? "Tên ảnh" : "Tên video",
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
      title: isImage ? "Xoá ảnh này?" : "Xoá video này?",
      message: isImage
        ? `Xoá "${v.title}" khỏi thư viện Cerno, kèm các bài nháp và lịch hẹn của nó. Bài đã đăng trên các nền tảng KHÔNG bị gỡ.`
        : `Xoá "${v.title}" khỏi thư viện Cerno, kèm các bài nháp và lịch hẹn của nó. Bài đã đăng trên Facebook, YouTube, TikTok, LinkedIn KHÔNG bị gỡ.`,
      confirmText: isImage ? "Xoá ảnh" : "Xoá video",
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
    ...(isImage ? [{ label: "Sửa ảnh", run: () => setEditing({ video: v }) }] : []),
    { label: "Đổi tên", run: () => void rename(v) },
    { label: isImage ? "Xoá ảnh" : "Xoá video", danger: true, run: () => void remove(v) },
  ];

  const listOf = (items: VideoItem[], by: GroupBy) => (
      <>{groupByPeriod(items, by).map((g) => (
      <div key={g.key}>
      {g.label && <h3 className={s.groupHead}>{g.label}</h3>}
      <div className={s.list} role="list">
        {g.items.map((v) => (
          <div key={v.id} role="listitem" className={s.listRow} data-on={v.id === detail} {...dnd(v)}>
            <button className={s.listMain} onClick={() => setDetail(v.id)}>
              <Thumb video={v} className={s.listThumb} />
              <span className={s.listTitle}><span data-i18n-skip>{v.title || "(chưa đặt tên)"}</span><HitLine hits={hits[v.id]} /></span>
              <StateChip state={videoState(v)} />
              <PlatformRow video={v} />
              <span className={s.listMeta}>{metaOf(v)}</span>
            </button>
            <CardMenu items={menuFor(v)} />
          </div>
        ))}
      </div>
      </div>
      ))}</>
  );
  const cardsOf = (items: VideoItem[], by: GroupBy) => (
      <>{groupByPeriod(items, by).map((g) => (
      <div key={g.key}>
      {g.label && <h3 className={s.groupHead}>{g.label}</h3>}
      {prefs.layout === "masonry" || prefs.layout === "mosaic" ? (
      <div className={prefs.layout === "masonry" ? s.masonry : s.mosaic}>
        {g.items.map((v, i) => (
          <div key={v.id} className={s.tile} data-on={v.id === detail} data-i={i % 7} style={prefs.layout === "masonry" ? { aspectRatio: tileRatio(v) } : undefined} {...dnd(v)}>
            <button className={s.tileMain} onClick={() => setDetail(v.id)} aria-label={v.title}>
              {v.thumbnailUrl ? <img src={v.thumbnailUrl} alt="" loading="lazy" draggable={false} /> : <span className={s.noThumb}>{isImage ? "🖼" : "▶"}</span>}
              <HoverPlay video={v} />
              <span className={s.tileShade} />
              <span className={s.tileTitle} data-i18n-skip>{v.title || "(chưa đặt tên)"}</span>
              {!isImage && v.durationSec !== null && <span className={s.dur}>{fmtDuration(v.durationSec)}</span>}
            </button>
            <CardMenu items={menuFor(v)} />
          </div>
        ))}
      </div>
      ) : (
      <div className={s.grid} data-tall={!isImage && kind === "short" && prefs.layout === "grid"} data-cols={prefs.layout === "grid3" ? 3 : prefs.layout === "grid5" ? 5 : undefined}>
        {g.items.map((v) => (
          <div key={v.id} className={s.card} data-on={v.id === detail} {...dnd(v)}>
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
              <HitLine hits={hits[v.id]} />
              <div className={s.cardMeta}>{metaOf(v)}</div>
            </div>
          </div>
        ))}
      </div>
      )}
      </div>
      ))}</>
  );

  let grid: ReactNode;
  if (data.videos === null) grid = <Spinner />;
  else if (all.length === 0)
    grid = (
      <button className={s.emptyDrop} onClick={() => input.current?.click()}>
        <span className={s.emptyIcon} aria-hidden>+</span>
        <b>{isImage ? "Thả ảnh đầu tiên vào đây" : "Thả video đầu tiên vào đây"}</b>
        <span>{isImage ? "JPG, PNG, WebP, HEIC · sửa ảnh ngay trên Cerno" : `MP4, MOV, WebM · tối đa ${MAX_VIDEO_BYTES / 1024 / 1024 / 1024} GB`}</span>
      </button>
    );
  else if (shown.length === 0 && searching) grid = <Spinner />;
  else if (shown.length === 0) grid = <p className={s.empty}>{isImage ? "Không có ảnh nào khớp bộ lọc." : "Không có video nào khớp bộ lọc."}</p>;
  else {
    const groups = (items: VideoItem[], by: GroupBy) => (view === "list" ? listOf(items, by) : cardsOf(items, by));
    grid = (
      <>
        {foldOlder && !thisMonth.length && <p className={s.empty}>{isImage ? "Tháng này chưa có ảnh nào." : "Tháng này chưa có video nào."}</p>}
        {groups(pageItems.filter((v) => !oldIds.has(v.id)), group)}
        {older.length > 0 && (at + 1) * PAGE_SIZE >= thisMonth.length && (
          <button className={s.olderHead} aria-expanded={showOlder} onClick={() => setShowOlder(!showOlder)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
            Các tháng trước <span className={s.count}>{`(${older.length})`}</span>
          </button>
        )}
        {groups(pageItems.filter((v) => oldIds.has(v.id)), "month")}
      </>
    );
  }

  return (
    <div className={s.lib} data-over={over} data-detail={current ? "1" : "0"} {...dropProps}>
      <input ref={input} type="file" accept={(isImage ? IMAGE_ACCEPT : ACCEPT).join(",")} multiple hidden onChange={(e) => e.target.files && void addFiles(e.target.files)} />
      <div className={s.mainCol}>
        <div className={s.sticky}>
        <div className={s.head}>
          <h1 className={s.h}>{isImage ? "Thư viện ảnh" : "Thư viện video"}</h1>
          <div className={s.pills} role="tablist" aria-label="Lọc theo trạng thái">
            {FILTERS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={filter === k} className={s.pill} onClick={() => setFilter(k)}>
                {label} <span className={s.count}>{`(${counts[k]})`}</span>
              </button>
            ))}
          </div>
          <span className={s.spacer} />
          {driveReady && (
            <button className={s.drive} onClick={() => void addFromDrive()}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d="M9 4h6l6 11-3 5H6l-3-5L9 4Z" /><path d="m9 4 6 11h6M15 4 6 20M3 15h12" /></svg>
              Nhập từ Google Drive
            </button>
          )}
          <button className={s.upload} data-tour="upload" onClick={() => input.current?.click()}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
            {isImage ? "Tải ảnh lên" : "Tải video lên"}
          </button>
        </div>
        {data.accounts.length === 0 && (
          <p className={s.hint}>
            Chưa kết nối tài khoản nào để đăng.{" "}
            <button className={s.textBtn} onClick={onGoAccounts}>{isImage ? "Kết nối Facebook, TikTok, LinkedIn" : "Kết nối Facebook, YouTube, TikTok, LinkedIn"}</button>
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
              {plats.map((p) => <option key={p} value={p}>{platformLabel(p, media)}</option>)}
            </select>
          </label>
{!isImage && <div className={s.seg} role="group" aria-label="Độ dài video" title="Tự nhận diện: dọc hoặc vuông và không quá 3 phút là Short">
            {([["", "Mọi độ dài"], ["short", "Short"], ["long", "Video dài"]] as const).map(([k, label]) => (
              <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {label} <span className={s.count}>{`(${kindCounts[k]})`}</span>
              </button>
            ))}
          </div>}
          <label className={s.select}>
            <select value={sort} onChange={(e) => { const k = e.target.value as LibrarySort; setSort(k); try { localStorage.setItem(`${orderKey}.on`, k === "manual" ? "1" : "0"); } catch { /* bỏ qua */ } }} aria-label="Sắp xếp">
              {SORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className={s.select}>
            <select value={group} onChange={(e) => setGroup(e.target.value as GroupBy)} aria-label="Nhóm theo thời gian">
              <option value="">Không nhóm</option>
              <option value="week">Theo tuần</option>
              <option value="month">Theo tháng</option>
              <option value="year">Theo năm</option>
            </select>
          </label>
          <div className={s.searchWrap}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input className={s.search} placeholder={isImage ? "Tìm tên, thẻ, nội dung ảnh" : "Tìm tên, thẻ, lời thoại, hình ảnh"} maxLength={MAX_QUERY} value={q} onChange={(e) => setQ(e.target.value)} aria-label={isImage ? "Tìm tên, thẻ, nội dung ảnh" : "Tìm tên, thẻ, lời thoại, hình ảnh"} />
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
        {!isImage && prefs.showTop && data.videos && all.length > 0 && <RecentActivity videos={all} chosen={prefs.topIds} onOpen={onOpen} />}
        {grid}
        <Pager at={at} pages={pages} onPage={setPage} />
      </div>
      {customizing && <LibraryCustomize prefs={prefs} videos={all} onSave={saveLibraryPrefs} onClose={() => setCustomizing(false)} />}
      {current && (
        <VideoDetail
          key={current.id}
          video={current}
          hits={hits[current.id]}
          onClose={() => setDetail(null)}
          onCompose={() => onOpen(current.id)}
          onDelete={() => void remove(current)}
          onRename={() => void rename(current)}
          onTag={setTag}
          onEdit={isImage ? () => setEditing({ video: current }) : undefined}
          onChanged={data.reload}
        />
      )}
      {editing && (
        <ImageEditor
          source={editing}
          onClose={() => setEditing(null)}
          onSaved={async (id) => {
            await data.reload();
            setDetail(id);
          }}
        />
      )}
      {editVideo && (
        <VideoEditor
          file={editVideo}
          onClose={() => setEditVideo(null)}
          onSkip={() => {
            const f = editVideo;
            setEditVideo(null);
            void uploadOne(f);
          }}
          onDone={(out) => {
            setEditVideo(null);
            void uploadOne(out);
          }}
        />
      )}
      {over && <div className={s.overlay}>{isImage ? "Thả để tải ảnh lên" : "Thả để tải video lên"}</div>}
    </div>
  );
}
