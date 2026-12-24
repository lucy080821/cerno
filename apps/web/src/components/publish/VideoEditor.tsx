"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { EditError, decodeMono, renderProject, videoMeta } from "@/lib/publish/video-render";
import {
  TEXT_COLORS, TEXT_ARTS, TRANSITIONS, MAX_TEXT_CHARS, MAX_TRANS, overlapInto, setTransition, activeAt, addAudio, addBroll, addImage, addText, appendSource, clipLen, clipStarts, emptyProject, fmtTime,
  flipClip, isUntouched, locate, moveClip, moveLayer, newId, patchAudio, patchImage, patchText, projectDuration, removeAudio, removeBroll, removeClip,
  removeImage, removeRanges, removeText, silentRanges, splitAt, turnClip,
  type Clip, type EditProject, type EditSource, type TextArt, type TextPos, type TextSize,
} from "@/lib/publish/video-edit";
import { ApiError, api } from "./api";
import { TranscriptPanel, type Speech } from "./TranscriptPanel";
import { useAnalyze } from "./use-analysis-settings";
import s from "./video-editor.module.css";

/** Một nguồn đang dùng trong trình sửa: file gốc (hoặc video ghép thêm, B-roll) cùng URL xem trước. */
type SrcView = EditSource & { blob: Blob; url: string };
type Panel = "tools" | "speech" | "text" | "broll" | "image" | "audio" | "trans";

const ZOOM_MAX = 40;
const textFont = (size: TextSize, art?: TextArt) => {
  const base = size === "s" ? 3.2 : size === "l" ? 6 : size === "xl" ? 8 : 4.4;
  return `${art === "title" ? base * 1.15 : base}cqh`;
};
const NICE_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200];
/** Bước vạch chia của thước: càng phóng to càng dày, chọn bước "đẹp" gần nhất sao cho cỡ 6 vạch trên một màn hình. */
export function rulerStep(total: number, zoom: number): number {
  const want = total / (6 * Math.max(1, zoom));
  return NICE_STEPS.find((n) => n >= want) ?? NICE_STEPS[NICE_STEPS.length - 1]!;
}

/** Icon nét mảnh cho thanh bên trái (đồng bộ với icon của landing). */
const railSvg = (d: React.ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false}>
    {d}
  </svg>
);
const ICON_CUT = railSvg(<><circle cx="6" cy="6" r="2.6" /><circle cx="6" cy="18" r="2.6" /><path d="M8.2 7.8 19 18.5M8.2 16.2 19 5.5" /></>);
const ICON_FILM = railSvg(<><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M7.5 5v14M16.5 5v14M3.5 9.5h4M3.5 14.5h4M16.5 9.5h4M16.5 14.5h4" /></>);
const ICON_IMAGE = railSvg(<><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m4.5 17.5 4.8-4.6 3.4 3.1 2.4-2.2 4.4 3.7" /></>);
const ICON_MUSIC = railSvg(<><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>);
const ICON_TEXT = railSvg(<><path d="M5 6.5V5h14v1.5M12 5v14M9 19h6" /></>);
const ICON_TRANS = railSvg(<><rect x="3" y="6" width="9" height="12" rx="2" /><rect x="12" y="6" width="9" height="12" rx="2" /><path d="M9 12h6M13 9.5l2.5 2.5-2.5 2.5" /></>);
const ICON_SPEECH = railSvg(<><path d="M4 5.5h16v10.5h-9l-4.5 3.5V16H4z" /><path d="M8 9.2h8M8 12.4h5" /></>);
const ICON_PLUS = railSvg(<path d="M12 5v14M5 12h14" />);

/** Thanh biểu tượng bên trái, theo thứ tự các lớp trên dòng thời gian. */
const RAIL: [Panel, React.ReactNode, string][] = [["tools", ICON_CUT, "Cắt & ghép"], ["speech", ICON_SPEECH, "Lời thoại"], ["broll", ICON_FILM, "B-roll"], ["image", ICON_IMAGE, "Ảnh"], ["audio", ICON_MUSIC, "Âm thanh"], ["text", ICON_TEXT, "Chữ"], ["trans", ICON_TRANS, "Chuyển cảnh"]];
/** Mô tả từng lớp (icon + tên) ở cột bên trái của dòng thời gian. */
const LANES: Array<{ kind: string; icon: string; label: string }> = [
  { kind: "clip", icon: "▣", label: "Video" },
  { kind: "broll", icon: "▦", label: "B-roll" },
  { kind: "image", icon: "▧", label: "Ảnh" },
  { kind: "audio", icon: "♪", label: "Âm thanh" },
  { kind: "text", icon: "T", label: "Chữ" },
];

/** Biến đổi CSS của khung xem trước cho đoạn đang hiện (gần đúng với lệnh xuất: lật trước, xoay sau). */
function viewTransform(c: Clip | undefined, ar: number): string | undefined {
  if (!c || (!c.flip && !c.turn)) return undefined;
  const parts: string[] = [];
  const turn = c.turn ?? 0;
  if (turn) {
    parts.push(`rotate(${turn}deg)`);
    if (turn === 90 || turn === 270) parts.push(`scale(${Math.min(ar, 1 / ar)})`);
  }
  if (c.flip) parts.push("scaleX(-1)");
  return parts.join(" ");
}
const MAIN = "src0";
const HISTORY_MAX = 50;

const POS: [TextPos, string][] = [["top", "Trên"], ["middle", "Giữa"], ["bottom", "Dưới"]];
const SIZE: [TextSize, string][] = [["s", "Nhỏ"], ["m", "Vừa"], ["l", "Lớn"], ["xl", "Rất lớn"]];

/**
 * Trình sửa video. Dùng ở hai nơi: (1) ngay sau khi chọn video để tải lên (có `onSkip`: bỏ qua và tải bản gốc);
 * (2) tính năng "Sửa video" riêng ở thanh bên (không có `onSkip`, chỉ xuất bản đã sửa). Cắt/ghép, xoá khoảng lặng, chèn chữ,
 * B-roll từ Pixabay, sửa bằng lời thoại (cần `videoId`: video đã nằm trong thư viện). Mọi thao tác ghi vào một dự án (lib/publish/video-edit.ts) và chỉ xuất ra file khi bấm "Xuất và tải lên".
 * Toàn bộ xử lý chạy trong trình duyệt.
 */
export function VideoEditor({ file, videoId, onSkip, onDone, onClose }: { file: File; videoId?: string; onSkip?: () => void; onDone: (out: File) => void; onClose: () => void }) {
  const dialog = useDialog();
  const canSkip = !!onSkip;
  /** Lời thoại của video gốc; null = chưa tải, "none" = AI chưa nghe video này. */
  const [speech, setSpeech] = useState<Speech | "none" | null>(null);
  const analyze = useAnalyze();

  const [media, setMedia] = useState<Record<string, SrcView>>({});
  const [project, setProject] = useState<EditProject | null>(null);
  const [history, setHistory] = useState<EditProject[]>([]);
  const [future, setFuture] = useState<EditProject[]>([]);
  const [zoom, setZoom] = useState(1);
  const tlRef = useRef<HTMLDivElement | null>(null);
  /** Điểm cần giữ nguyên vị trí khi đổi mức zoom: tỉ lệ trên toàn dải và vị trí so với mép trái vùng nhìn. */
  const anchorRef = useRef<{ frac: number; off: number } | null>(null);
  const zoomTo = (next: number, clientX?: number) => {
    const z = Math.max(1, Math.min(ZOOM_MAX, Number(next.toFixed(2))));
    const el = tlRef.current;
    if (el && z !== zoom) {
      const rect = el.getBoundingClientRect();
      const off = clientX != null ? clientX - rect.left : rect.width / 2;
      anchorRef.current = { frac: (el.scrollLeft + off) / Math.max(1, el.scrollWidth), off };
    }
    setZoom(z);
  };
  const [loop, setLoop] = useState(false);
  const [transDur, setTransDur] = useState(0.6);
  const loopRef = useRef(false);
  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selClip, setSelClip] = useState<string | null>(null);
  const [selText, setSelText] = useState<string | null>(null);
  const [selBroll, setSelBroll] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("tools");
  const [busy, setBusy] = useState<{ label: string; pct?: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Array<{ id: number; thumb: string; file: string; duration: number; page: string }>>([]);
  const [searching, setSearching] = useState(false);
  const [quality, setQuality] = useState<"fast" | "keep">("fast");
  const videos = useRef<Record<string, HTMLVideoElement | null>>({});
  const audioEls = useRef<Record<string, HTMLAudioElement | null>>({});
  const imgRef = useRef<HTMLInputElement | null>(null);
  const audRef = useRef<HTMLInputElement | null>(null);
  const [selImage, setSelImage] = useState<string | null>(null);
  const [selAudio, setSelAudio] = useState<string | null>(null);
  const brollEl = useRef<HTMLVideoElement | null>(null);
  const counter = useRef(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Nạp file gốc: thời lượng, kích thước rồi dự án trống.
  useEffect(() => {
    let alive = true;
    const url = URL.createObjectURL(file);
    (async () => {
      const meta = await videoMeta(file);
      if (!alive) return;
      if (!meta) {
        setErr("Trình duyệt không mở được video này. Bạn có thể tải bản gốc.");
        return;
      }
      const src: SrcView = { id: MAIN, file: "in0.mp4", name: file.name, duration: meta.duration, width: meta.width, height: meta.height, kind: "video", blob: file, url };
      setMedia({ [MAIN]: src });
      setProject(emptyProject(src));
    })();
    return () => {
      alive = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  async function loadSpeech() {
    if (!videoId) return;
    try {
      const a = (await api.videoUrl(videoId)).analysis;
      setSpeech(a?.words?.length ? { words: a.words, segments: a.segments ?? [] } : "none");
    } catch (e) {
      setSpeech("none");
      setErr(e instanceof ApiError ? e.message : "Không tải được lời thoại của video.");
    }
  }
  useEffect(() => {
    if (panel === "speech" && speech === null) void loadSpeech();
  }, [panel]);
  async function hear() {
    if (!videoId) return;
    setErr(null);
    const e = await analyze.run(videoId, file);
    if (e) setErr(e);
    await loadSpeech();
  }
  function cutWords(ranges: Array<[number, number]>, count: number) {
    if (!project) return;
    const next = removeRanges(project, MAIN, ranges);
    if (next === project) return setNotice("Không cắt được: phải còn ít nhất một đoạn, và video có tối đa 300 đoạn.");
    commit(() => ({ ...next, precise: true }));
    setNotice(`Đã cắt ${count} từ. Bấm hoàn tác để lấy lại.`);
  }

  // Ghi vào dự án: lưu bản cũ để hoàn tác.
  const commit = (fn: (p: EditProject) => EditProject) => {
    if (!project) return;
    const next = fn(project);
    if (next === project) return;
    setHistory((h) => [...h.slice(-(HISTORY_MAX - 1)), project]);
    setFuture([]);
    setProject(next);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last || !project) return;
    setHistory(history.slice(0, -1));
    setFuture((f) => [...f, project]);
    setProject(last);
    setPlaying(false);
  };
  const redo = () => {
    const next = future[future.length - 1];
    if (!next || !project) return;
    setFuture(future.slice(0, -1));
    setHistory((h) => [...h, project]);
    setProject(next);
    setPlaying(false);
  };

  const starts = useMemo(() => (project ? clipStarts(project.clips) : []), [project]);
  const total = project ? projectDuration(project) : 0;
  const pct = (sec: number) => (total > 0 ? `${(sec / total) * 100}%` : "0%");
  const loc = project ? locate(project.clips, t) : null;
  const activeSrc = loc?.clip.src ?? MAIN;
  const shownText = project ? activeAt(project.texts, t) : [];
  const shownBroll = project ? activeAt(project.broll, t) : [];
  const edited = project && media[MAIN] ? !isUntouched(project, media[MAIN]!) : false;
  const ar = (media[MAIN]?.width || 16) / (media[MAIN]?.height || 9);
  /** Đoạn được tác động bởi Lật/Xoay: đoạn đang chọn, không có thì đoạn đang phát. */
  const target = selClip ?? loc?.clip.id ?? null;
  const images = project?.images ?? [];
  const audio = project?.audio ?? [];

  // Đặt đầu hình của nguồn đang hiện ở đúng thời điểm `t` khi không phát.
  useEffect(() => {
    if (!project || playing || !loc) return;
    const el = videos.current[loc.clip.src];
    if (el && Math.abs(el.currentTime - loc.srcTime) > 0.02) el.currentTime = loc.srcTime;
    for (const [id, v] of Object.entries(videos.current)) if (id !== loc.clip.src && v) v.pause();
  }, [t, project, playing, loc]);

  // Video B-roll đang phủ: đặt đúng đoạn của nó.
  useEffect(() => {
    const b = project ? activeAt(project.broll, t)[0] : undefined;
    const el = brollEl.current;
    if (!b || !el) return;
    const want = b.srcIn + (t - b.at);
    if (Math.abs(el.currentTime - want) > 0.2) el.currentTime = want;
  }, [t, project]);

  // Sau khi đổi zoom: giữ điểm neo đứng yên trong vùng nhìn.
  useLayoutEffect(() => {
    const el = tlRef.current;
    const a = anchorRef.current;
    anchorRef.current = null;
    if (el && a) el.scrollLeft = a.frac * el.scrollWidth - a.off;
  }, [zoom]);

  // Ctrl/⌘ + lăn chuột (hoặc chụm hai ngón trên bàn di chuột) để zoom quanh con trỏ.
  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;
  useEffect(() => {
    const el = tlRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomToRef.current(zoomRef.current * Math.exp(-e.deltaY * 0.005), e.clientX);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [project !== null]);

  // Đang phát khi đã zoom: kéo vùng nhìn theo vạch đỏ.
  useEffect(() => {
    const el = tlRef.current;
    if (!el || !playing || zoom <= 1 || total <= 0) return;
    const x = (t / total) * el.scrollWidth;
    if (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = x - el.clientWidth * 0.3;
  }, [t, playing, zoom, total]);

  // Phát: đi qua từng đoạn của dải chính; hết đoạn thì dừng.
  const idxRef = useRef(0);
  useEffect(() => {
    if (!playing || !project) return;
    let raf = 0;
    const clips = project.clips;
    const st = clipStarts(clips);
    const tick = () => {
      const c = clips[idxRef.current];
      const el = c ? videos.current[c.src] : null;
      if (!c || !el) return setPlaying(false);
      const span = idxRef.current + 1 < clips.length ? st[idxRef.current + 1]! - st[idxRef.current]! : clipLen(c);
      if (el.currentTime >= c.in + span - 0.04) {
        const nextIdx = idxRef.current + 1;
        if (nextIdx >= clips.length && loopRef.current) {
          // Lặp lại: quay về đầu dải rồi tiếp tục phát.
          el.pause();
          idxRef.current = 0;
          const first = clips[0]!;
          const fe = videos.current[first.src];
          setT(0);
          if (fe) {
            fe.currentTime = first.in;
            void fe.play().catch(() => undefined);
          }
          raf = requestAnimationFrame(tick);
          return;
        }
        if (nextIdx >= clips.length) {
          el.pause();
          setT(projectDuration({ clips }));
          return setPlaying(false);
        }
        idxRef.current = nextIdx;
        const nc = clips[nextIdx]!;
        const ne = videos.current[nc.src];
        if (ne && ne !== el) el.pause();
        if (ne) {
          ne.currentTime = nc.in;
          void ne.play().catch(() => undefined);
        }
      } else {
        setT(st[idxRef.current]! + (el.currentTime - c.in));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, project]);

  // Âm thanh thêm: phát đúng vị trí khi đang phát, dừng khi ra ngoài khoảng của nó hoặc khi dừng.
  useEffect(() => {
    for (const a of audio) {
      const el = audioEls.current[a.id];
      if (!el) continue;
      const on = playing && t >= a.at && t < a.at + a.dur;
      if (on) {
        const want = a.srcIn + (t - a.at);
        if (el.paused || Math.abs(el.currentTime - want) > 0.25) el.currentTime = want;
        if (el.paused) void el.play().catch(() => undefined);
      } else if (!el.paused) el.pause();
    }
  }, [t, playing, project]);

  // Đổi dự án khi đang phát thì dừng để khỏi lệch đoạn.
  useEffect(() => {
    setPlaying(false);
  }, [project?.clips.length]);

  const togglePlay = () => {
    if (!project) return;
    if (playing) {
      for (const v of Object.values(videos.current)) v?.pause();
      return setPlaying(false);
    }
    const start = t >= total - 0.05 ? 0 : t;
    setT(start);
    const l = locate(project.clips, start);
    if (!l) return;
    idxRef.current = l.index;
    const el = videos.current[l.clip.src];
    if (!el) return;
    for (const [id, v] of Object.entries(videos.current)) if (id !== l.clip.src) v?.pause();
    el.currentTime = l.srcTime;
    void el.play().catch(() => undefined);
    setPlaying(true);
  };

  /** Vị trí ngang (toạ độ màn hình) của vạch đỏ nếu đang nhìn thấy, để zoom quanh nó; không thì quanh giữa vùng nhìn. */
  const playheadX = () => {
    const el = tlRef.current;
    if (!el || total <= 0) return undefined;
    const x = el.getBoundingClientRect().left + (t / total) * el.scrollWidth - el.scrollLeft;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right ? x : undefined;
  };

  const seekFromX = (clientX: number, rect: DOMRect) => {
    if (!project || total <= 0) return;
    const f = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setPlaying(false);
    setT(Math.min(total, f * total));
  };

  // Phím tắt: Space phát/dừng, Ctrl/⌘+Z hoàn tác, Delete xoá mục đang chọn.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && e.shiftKey) {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (selText && project?.texts.some((x) => x.id === selText)) { commit((p) => removeText(p, selText)); setSelText(null); }
        else if (selBroll && project?.broll.some((x) => x.id === selBroll)) { commit((p) => removeBroll(p, selBroll)); setSelBroll(null); }
        else removeSelectedClip();
      } else if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- thao tác ----------------------------------------------------------------------------
  const cutHere = () => {
    setPlaying(false);
    const before = project?.clips.length ?? 0;
    commit((p) => splitAt(p, t));
    if (project && project.clips.length === before) setNotice("Không cắt được ở đây (quá sát mép đoạn).");
  };

  const removeSelectedClip = () => {
    const id = selClip ?? loc?.clip.id ?? null;
    if (!project || !id) return;
    if (project.clips.length <= 1) return setNotice("Phải còn ít nhất một đoạn.");
    commit((p) => removeClip(p, id));
    setSelClip(null);
  };

  async function cutSilence() {
    if (!project || !media[MAIN]) return;
    setBusy({ label: "Đang tìm khoảng lặng…" });
    try {
      const dec = await decodeMono(media[MAIN]!.blob, 8000);
      if (!dec) return setNotice("Không đọc được âm thanh của video này, không xoá được khoảng lặng.");
      const ranges = silentRanges(dec.samples, dec.rate, { minSilence: 0.5, pad: 0.12, sensitivity: 0.5 });
      if (!ranges.length) return setNotice("Không thấy khoảng lặng đủ dài để xoá.");
      commit((p) => removeRanges(p, MAIN, ranges));
      setNotice(`Đã xoá ${ranges.length} khoảng lặng.`);
    } finally {
      setBusy(null);
    }
  }

  async function addClipFile(f: File) {
    setBusy({ label: "Đang đọc video ghép thêm…" });
    try {
      const meta = await videoMeta(f);
      if (!meta) return setNotice("Không mở được video đó.");
      const id = `s${++counter.current}${newId("")}`;
      const src: SrcView = { id, file: `in${id}.mp4`, name: f.name, duration: meta.duration, width: meta.width, height: meta.height, kind: "video", blob: f, url: URL.createObjectURL(f) };
      setMedia((m) => ({ ...m, [id]: src }));
      commit((p) => appendSource(p, src));
    } finally {
      setBusy(null);
    }
  }

  async function addImageFile(f: File) {
    if (!project) return;
    const url = URL.createObjectURL(f);
    const dims = await new Promise<{ w: number; h: number } | null>((res) => {
      const im = new Image();
      im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight });
      im.onerror = () => res(null);
      im.src = url;
    });
    if (!dims) {
      URL.revokeObjectURL(url);
      return setNotice("Không mở được ảnh đó.");
    }
    const id = `m${++counter.current}${newId("")}`;
    const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
    const src: SrcView = { id, file: `im${id}.${ext}`, name: f.name, duration: 0, width: dims.w, height: dims.h, kind: "image", blob: f, url };
    setMedia((m) => ({ ...m, [id]: src }));
    const r = addImage(project, src, t, 3);
    if (!r.id) return setNotice("Đã đủ số ảnh trên dải.");
    commit(() => r.project);
    setSelImage(r.id);
    setPanel("image");
  }

  async function addAudioFile(f: File) {
    if (!project) return;
    setBusy({ label: "Đang tải âm thanh…" });
    try {
      const url = URL.createObjectURL(f);
      const dur = await new Promise<number | null>((res) => {
        const a = document.createElement("audio");
        a.preload = "metadata";
        a.onloadedmetadata = () => res(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : null);
        a.onerror = () => res(null);
        a.src = url;
      });
      if (!dur) {
        URL.revokeObjectURL(url);
        return setNotice("Không mở được file âm thanh đó.");
      }
      const id = `a${++counter.current}${newId("")}`;
      const ext = (f.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "mp3";
      const src: SrcView = { id, file: `au${id}.${ext}`, name: f.name, duration: dur, width: 0, height: 0, kind: "audio", blob: f, url };
      setMedia((m) => ({ ...m, [id]: src }));
      const r = addAudio(project, src, t);
      if (!r.id) return setNotice("Đã đủ số âm thanh trên dải.");
      commit(() => r.project);
      setSelAudio(r.id);
      setPanel("audio");
    } finally {
      setBusy(null);
    }
  }

  const addTextHere = (art?: TextArt) => {
    if (!project) return;
    const { project: next, id } = addText(project, t, undefined, art);
    if (!id) return setNotice("Đã đủ số lớp chữ.");
    commit(() => next);
    setSelText(id);
    setPanel("text");
  };

  async function searchBroll(e?: FormEvent) {
    e?.preventDefault();
    const term = q.trim();
    if (!term) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/publish/pixabay?q=${encodeURIComponent(term)}&lang=vi&orientation=all`);
      const json = (await res.json().catch(() => ({}))) as { hits?: Array<{ id: number; thumb: string; file: string; duration: number; pageUrl: string }>; error?: string };
      if (!res.ok) return setNotice(json.error ?? "Không tìm được B-roll.");
      setHits((json.hits ?? []).map((h) => ({ id: h.id, thumb: h.thumb, file: h.file, duration: h.duration, page: h.pageUrl })));
      if (!json.hits?.length) setNotice("Không có B-roll cho từ khoá này. Thử từ khoá tiếng Anh.");
    } catch {
      setNotice("Không kết nối được tới máy chủ tìm B-roll.");
    } finally {
      setSearching(false);
    }
  }

  async function addBrollHit(h: { id: number; file: string }) {
    if (!project) return;
    setBusy({ label: "Đang tải B-roll từ Pixabay…" });
    try {
      const res = await fetch(`/api/publish/pixabay/file?u=${encodeURIComponent(h.file)}`);
      if (!res.ok) return setNotice("Không tải được B-roll này, thử video khác.");
      const blob = await res.blob();
      const meta = await videoMeta(blob);
      if (!meta) return setNotice("Không mở được B-roll này.");
      const id = `b${++counter.current}${newId("")}`;
      const src: SrcView = { id, file: `br${id}.mp4`, name: `Pixabay ${h.id}`, duration: meta.duration, width: meta.width, height: meta.height, kind: "broll", blob, url: URL.createObjectURL(blob) };
      setMedia((m) => ({ ...m, [id]: src }));
      const r = addBroll(project, src, t, 4);
      if (!r.id) return setNotice("Đã đủ số B-roll.");
      commit(() => r.project);
      setSelBroll(r.id);
      setPanel("broll");
    } catch {
      setNotice("Không tải được B-roll, thử lại.");
    } finally {
      setBusy(null);
    }
  }

  async function exportAndDone() {
    if (!project) return;
    setPlaying(false);
    const ctrl = new AbortController();
    setBusy({ label: "Đang xuất video…", pct: 0 });
    try {
      const blob = await renderProject({
        project,
        sources: media,
        quality,
        signal: ctrl.signal,
        onStage: (label) => setBusy((b) => ({ label, pct: b?.pct })),
        onProgress: (p) => setBusy((b) => ({ label: b?.label ?? "Đang xuất video…", pct: p })),
      });
      const name = `${media[MAIN]?.name.replace(/\.[^.]+$/, "") || "video"}-sua.mp4`;
      onDone(new File([blob], name, { type: "video/mp4" }));
    } catch (e) {
      setBusy(null);
      await dialog.alert({ title: "Không xuất được video", message: e instanceof EditError ? e.message : "Thử lại sau." });
    }
  }

  const selectedClip = project?.clips.find((c) => c.id === selClip) ?? null;
  const selectedText = project?.texts.find((x) => x.id === (selText ?? "")) ?? null;
  const selectedBroll = project?.broll.find((x) => x.id === (selBroll ?? "")) ?? null;
  const brollSrc = selectedBroll ? media[selectedBroll.src] : undefined;

  if (err) {
    return (
      <div className={s.overlay} role="dialog" aria-modal="true">
        <div className={s.modal} style={{ height: "auto", maxWidth: 460 }}>
          <div className={s.head}><h2>Sửa video</h2><span className={s.spacer} /><button className={s.close} onClick={onClose} aria-label="Đóng">×</button></div>
          <div style={{ padding: 16 }}>
            <p className={s.err}>{err}</p>
            {canSkip && <div className={s.foot}><span className={s.spacer} /><button className={s.primary} onClick={onSkip}>Tải bản gốc</button></div>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Sửa video">
      <div className={s.modal}>
        <div className={s.head}>
          <h2>Sửa video</h2>
          <small>{file.name}</small>
          <span className={s.spacer} />
          <div className={s.histGroup}>
            <button className={s.iconBtn} onClick={undo} disabled={!history.length} aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)">↶</button>
            <button className={s.iconBtn} onClick={redo} disabled={!future.length} aria-label="Làm lại" title="Làm lại (Ctrl+Shift+Z)">↷</button>
          </div>
          {canSkip && <button className={s.ghost} onClick={onSkip} disabled={!!busy}>Bỏ qua, tải bản gốc</button>}
          <button className={s.primary} onClick={() => void exportAndDone()} disabled={!project || !!busy || !edited}>Xuất và tải lên</button>
          <button className={s.close} onClick={onClose} aria-label="Đóng">×</button>
        </div>
        {notice && <div className={s.notice} role="status" onClick={() => setNotice(null)}>{notice}</div>}

        <div className={s.body}>
          <nav className={s.rail} aria-label="Công cụ sửa">
            {RAIL.map(([k, glyph, label]) => (
              <button key={k} className={s.railBtn} aria-pressed={panel === k} onClick={() => setPanel(k)}>
                <span className={s.glyph} aria-hidden>{glyph}</span>
                {label}
              </button>
            ))}
            <button className={s.railBtn} onClick={() => fileRef.current?.click()} disabled={!project}>
              <span className={s.glyph} aria-hidden>{ICON_PLUS}</span>
              Ghép video
            </button>
          </nav>
          <div className={s.main}>
            <div className={s.wrap} style={{ flex: 1 }}>
              <div className={s.stage}>
                <div className={s.screen} style={{ "--ar": ar } as CSSProperties}>
                  {Object.values(media).filter((m) => m.kind === "video").map((m) => (
                    <video
                      key={m.id}
                      ref={(el) => {
                        videos.current[m.id] = el;
                      }}
                      src={m.url}
                      muted={false}
                      playsInline
                      preload="auto"
                      style={{ display: m.id === activeSrc ? "block" : "none", transform: m.id === activeSrc ? viewTransform(loc?.clip, ar) : undefined }}
                    />
                  ))}
                  {activeAt(images, t).map((im) => (
                    <img key={im.id} src={media[im.src]?.url} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                  ))}
                  {shownBroll.map((b) => (
                    <video key={b.id} ref={brollEl} className={s.broll} src={media[b.src]?.url} muted playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                  ))}
                  <div className={s.textLayer}>
                    {shownText.map((x) => (
                      <div key={x.id} className={s.text} data-pos={x.pos} data-box={x.box} data-art={x.art ?? "plain"} data-on={selText === x.id} style={{ color: x.color, ["--art" as string]: x.color, fontWeight: x.bold ? 700 : 400, fontSize: textFont(x.size, x.art) }}>
                        <span>{x.text}</span>
                      </div>
                    ))}
                  </div>
                  {audio.map((a) => (
                    <audio key={a.id} ref={(el) => { audioEls.current[a.id] = el; }} src={media[a.src]?.url} preload="auto" />
                  ))}
                  {busy && (
                    <div className={s.progress}>
                      <div>
                        {busy.pct === undefined ? <Spinner size={30} label={busy.label} /> : <><b>{busy.label}</b><div className={s.bar}><span style={{ width: `${busy.pct}%` }} /></div><small>{busy.pct}%</small></>}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className={s.tools} role="toolbar" aria-label="Công cụ dòng thời gian">
              <button className={s.tIcon} onClick={undo} disabled={!history.length} aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)">↶</button>
              <button className={s.tIcon} onClick={redo} disabled={!future.length} aria-label="Làm lại" title="Làm lại (Ctrl+Shift+Z)">↷</button>
              <span className={s.sep} />
              <button className={s.tIcon} onClick={cutHere} disabled={!project} aria-label="Tách tại vạch" title="Tách tại vạch">✂</button>
              <button className={s.tIcon} onClick={removeSelectedClip} disabled={!project || project.clips.length <= 1} aria-label="Xoá đoạn" title="Xoá đoạn đang chọn">⌫</button>
              <span className={s.sep} />
              <button className={s.tIcon} onClick={() => project && target && commit((p) => flipClip(p, target))} disabled={!project || !target} aria-label="Lật ngang" title="Lật ngang đoạn đang chọn">⇋</button>
              <button className={s.tIcon} onClick={() => project && target && commit((p) => turnClip(p, target))} disabled={!project || !target} aria-label="Xoay 90 độ" title="Xoay 90° đoạn đang chọn">⟳</button>
              <button className={s.tIcon} onClick={() => project && selClip && commit((p) => moveClip(p, selClip, -1))} disabled={!project || !selClip} aria-label="Chuyển đoạn sang trái" title="Chuyển đoạn sang trái">←</button>
              <button className={s.tIcon} onClick={() => project && selClip && commit((p) => moveClip(p, selClip, 1))} disabled={!project || !selClip} aria-label="Chuyển đoạn sang phải" title="Chuyển đoạn sang phải">→</button>
              <span className={s.sep} />
              {(() => {
                const ov = panel === "text" && selText ? ["text", selText] as const : panel === "image" && selImage ? ["image", selImage] as const : panel === "broll" && selBroll ? ["broll", selBroll] as const : null;
                return (<>
                  <button className={s.tIcon} onClick={() => ov && commit((p) => moveLayer(p, ov[0], ov[1], 1))} disabled={!project || !ov} aria-label="Đưa lớp lên trên" title="Đưa lớp (chữ/ảnh/B-roll đang chọn) lên trên">⬆</button>
                  <button className={s.tIcon} onClick={() => ov && commit((p) => moveLayer(p, ov[0], ov[1], -1))} disabled={!project || !ov} aria-label="Đưa lớp xuống dưới" title="Đưa lớp (chữ/ảnh/B-roll đang chọn) xuống dưới">⬇</button>
                </>);
              })()}
              <span className={s.spacer} />
              <select className={s.select} value={quality} onChange={(e) => setQuality(e.target.value as "fast" | "keep")} aria-label="Chất lượng xuất">
                <option value="fast">Xuất nhanh (720p)</option>
                <option value="keep">Giữ độ phân giải</option>
              </select>
            </div>

            <div className={s.timeline}>
              <div className={s.transport}>
                <button className={`${s.tool} ${s.play}`} onClick={togglePlay} disabled={!project} aria-label={playing ? "Dừng" : "Phát"}>{playing ? "❚❚" : "▶"}</button>
                <span className={s.time}>{fmtTime(t)} / {fmtTime(total)}</span>
                <button className={s.tool} aria-pressed={loop} onClick={() => setLoop((v) => !v)} title="Lặp lại khi hết video">↻ Lặp</button>
                <span className={s.spacer} />
                <div className={s.zoom} role="group" aria-label="Thu phóng dòng thời gian">
                  <button className={s.iconBtn} onClick={() => zoomTo(zoom / 1.5, playheadX())} disabled={zoom <= 1} aria-label="Thu nhỏ dòng thời gian">−</button>
                  <input className={s.zoomRange} type="range" min={0} max={100} value={Math.round((Math.log(zoom) / Math.log(ZOOM_MAX)) * 100)} onChange={(e) => zoomTo(Math.exp((Number(e.target.value) / 100) * Math.log(ZOOM_MAX)), playheadX())} aria-label="Mức thu phóng" />
                  <button className={s.tool} onClick={() => zoomTo(1)} disabled={zoom === 1}>Vừa khung</button>
                  <button className={s.iconBtn} onClick={() => zoomTo(zoom * 1.5, playheadX())} disabled={zoom >= ZOOM_MAX} aria-label="Phóng to dòng thời gian">+</button>
                </div>
              </div>
              <div className={s.tlScroll} ref={tlRef}>
              <div className={s.tracks} style={{ width: `${zoom * 100}%` }}>
                <div className={s.lane}>
                  <span className={s.laneGutter} />
                  <div className={s.ruler} onClick={(e) => seekFromX(e.clientX, e.currentTarget.getBoundingClientRect())}>
                    {total > 0 && Array.from({ length: Math.floor(total / rulerStep(total, zoom)) + 1 }, (_, k) => k * rulerStep(total, zoom)).filter((x) => x < total - rulerStep(total, zoom) * 0.35 || x === 0).map((x) => <span key={x} style={{ left: pct(x) }}>{fmtTime(x, false)}</span>)}
                  </div>
                </div>

                {/* Lớp Video: các đoạn của dải chính. */}
                <div className={s.lane}>
                  <span className={s.laneHead}><i aria-hidden>{LANES[0]!.icon}</i>{LANES[0]!.label}</span>
                  <div className={s.track} data-kind="clip" onClick={(e) => seekFromX(e.clientX, e.currentTarget.getBoundingClientRect())}>
                    {project?.clips.map((c, i) => {
                      const src = media[c.src];
                      return (
                        <div
                          key={c.id}
                          className={s.block}
                          data-kind="clip"
                          data-alt={i % 2 === 1}
                          data-src={c.src === MAIN ? "main" : "other"}
                          data-on={selClip === c.id}
                          style={{ left: pct(starts[i]!), width: pct(clipLen(c)) }}
                          title={src?.name}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelClip(c.id);
                            setPanel("tools");
                            seekFromX(e.clientX, (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect());
                          }}
                        >
                          {c.flip && <span aria-hidden>⇋</span>}
                          {c.turn ? <span aria-hidden>⟳{c.turn}</span> : null}
                          {i + 1} · {fmtTime(clipLen(c), false)}
                        </div>
                      );
                    })}
                    {project?.clips.map((c, i) =>
                      i === 0 ? null : (
                        <button
                          key={`tr-${c.id}`}
                          className={s.transMark}
                          data-on={!!c.trans && overlapInto(project.clips, i) > 0}
                          style={{ left: pct(starts[i]! + (overlapInto(project.clips, i) || 0) / 2) }}
                          title={c.trans ? `Chuyển cảnh: ${TRANSITIONS.find((x) => x.kind === c.trans!.kind)?.label ?? ""}` : "Thêm chuyển cảnh"}
                          aria-label="Chuyển cảnh giữa hai đoạn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelClip(c.id);
                            setPanel("trans");
                          }}
                        >
                          {c.trans && overlapInto(project.clips, i) > 0 ? "⇄" : "+"}
                        </button>
                      ),
                    )}
                    {total > 0 && <div className={s.playhead} style={{ left: pct(t) }} />}
                  </div>
                </div>

                {/* Lớp B-roll. */}
                <div className={s.lane}>
                  <span className={s.laneHead}><i aria-hidden>{LANES[1]!.icon}</i>{LANES[1]!.label}</span>
                  <div className={s.track} data-kind="broll" onClick={(e) => seekFromX(e.clientX, e.currentTarget.getBoundingClientRect())}>
                    {project?.broll.map((b) => (
                      <div key={b.id} className={s.block} data-kind="broll" data-on={selBroll === b.id} style={{ left: pct(b.at), width: pct(b.dur) }} onClick={(e) => { e.stopPropagation(); setSelBroll(b.id); setPanel("broll"); }}>
                        {media[b.src]?.name ?? "B-roll"}
                      </div>
                    ))}
                    {total > 0 && <div className={s.playhead} style={{ left: pct(t) }} />}
                  </div>
                </div>

                {/* Lớp Ảnh. */}
                <div className={s.lane}>
                  <span className={s.laneHead}><i aria-hidden>{LANES[2]!.icon}</i>{LANES[2]!.label}</span>
                  <div className={s.track} data-kind="image" onClick={(e) => seekFromX(e.clientX, e.currentTarget.getBoundingClientRect())}>
                    {images.map((im) => (
                      <div key={im.id} className={s.block} data-kind="image" data-on={selImage === im.id} style={{ left: pct(im.at), width: pct(im.dur) }} onClick={(e) => { e.stopPropagation(); setSelImage(im.id); setPanel("image"); }}>
                        {media[im.src]?.name ?? "Ảnh"}
                      </div>
                    ))}
                    {total > 0 && <div className={s.playhead} style={{ left: pct(t) }} />}
                  </div>
                </div>

                {/* Lớp Âm thanh. */}
                <div className={s.lane}>
                  <span className={s.laneHead}><i aria-hidden>{LANES[3]!.icon}</i>{LANES[3]!.label}</span>
                  <div className={s.track} data-kind="audio" onClick={(e) => seekFromX(e.clientX, e.currentTarget.getBoundingClientRect())}>
                    {audio.map((a) => (
                      <div key={a.id} className={s.block} data-kind="audio" data-on={selAudio === a.id} style={{ left: pct(a.at), width: pct(a.dur) }} onClick={(e) => { e.stopPropagation(); setSelAudio(a.id); setPanel("audio"); }}>
                        {media[a.src]?.name ?? "Âm thanh"}
                      </div>
                    ))}
                    {total > 0 && <div className={s.playhead} style={{ left: pct(t) }} />}
                  </div>
                </div>

                {/* Lớp Chữ. */}
                <div className={s.lane}>
                  <span className={s.laneHead}><i aria-hidden>{LANES[4]!.icon}</i>{LANES[4]!.label}</span>
                  <div className={s.track} data-kind="text" onClick={(e) => seekFromX(e.clientX, e.currentTarget.getBoundingClientRect())}>
                    {project?.texts.map((x) => (
                      <div key={x.id} className={s.block} data-kind="text" data-on={selText === x.id} style={{ left: pct(x.at), width: pct(x.dur) }} onClick={(e) => { e.stopPropagation(); setSelText(x.id); setPanel("text"); }}>
                        {x.text}
                      </div>
                    ))}
                    {total > 0 && <div className={s.playhead} style={{ left: pct(t) }} />}
                  </div>
                </div>
              </div>
              </div>
            </div>
          </div>

          <aside className={s.side}>

            {panel === "tools" && (
              <div className={s.pane}>
                <span className={s.label}>Cắt và ghép</span>
                <p className={s.hint}>Đặt vạch đỏ bằng cách bấm dòng thời gian, rồi cắt. Bấm một đoạn để chọn, Space để phát hoặc dừng.</p>
                <button className={s.btn} onClick={cutHere} disabled={!project}>✂ Cắt tại vạch</button>
                <input ref={fileRef} type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addClipFile(f); }} />
                <button className={s.btn} onClick={() => fileRef.current?.click()} disabled={!project}>＋ Ghép thêm video</button>
                <span className={s.label}>Làm sạch</span>
                <button className={s.btn} onClick={() => void cutSilence()} disabled={!project}>Xoá khoảng lặng</button>
                <p className={s.hint}>Tìm các chỗ im lặng dài hơn nửa giây và bỏ đi, chừa một chút đệm hai bên để lời nói không bị cụt.</p>
                <span className={s.label}>Chèn</span>
                <button className={s.btn} onClick={() => addTextHere()} disabled={!project}>T Thêm chữ tại vạch</button>
                <button className={s.btn} onClick={() => setPanel("broll")} disabled={!project}>▦ Tìm B-roll</button>
                <span className={s.label}>Xuất</span>
                <p className={s.hint}>
                  {canSkip
                    ? <>Có thể bỏ qua hết các bước này: bấm &ldquo;Bỏ qua, tải bản gốc&rdquo; để tải video nguyên bản.</>
                    : <>Xuất để lưu video đã sửa thành một video mới trong thư viện. Video gốc vẫn được giữ nguyên.</>}
                </p>
              </div>
            )}

            {panel === "speech" && (
              <div className={s.pane}>
                {!videoId ? (
                  <><span className={s.label}>Sửa bằng lời thoại</span><p className={s.hint}>Tính năng này cần video đã nằm trong thư viện. Hãy tải video lên trước, rồi mở lại từ trang Sửa video.</p></>
                ) : analyze.busy ? (
                  <Spinner size={24} label={analyze.busy} />
                ) : speech === null ? (
                  <Spinner size={24} label="Đang mở lời thoại…" />
                ) : speech === "none" ? (
                  <><span className={s.label}>Sửa bằng lời thoại</span><p className={s.hint}>AI chưa nghe video này. Nghe xong, bạn chỉ cần bôi chữ muốn bỏ là đoạn video đó được cắt.</p><button className={s.primary} onClick={() => void hear()}>Để AI nghe video</button></>
                ) : (
                  project && <TranscriptPanel speech={speech} clips={project.clips} srcId={MAIN} now={loc?.clip.src === MAIN ? loc.srcTime : null} onSeek={(x) => { setPlaying(false); setT(x); }} onCut={cutWords} />
                )}
              </div>
            )}

            {panel === "text" && (
              <div className={s.pane}>
                {!selectedText ? (
                  <>
                    <p className={s.hint}>Chọn một chữ trên dòng &ldquo;Chữ&rdquo; để sửa nội dung, hoặc thêm chữ mới tại vạch hiện tại.</p>
                    <ArtGallery disabled={!project} onPick={(a) => addTextHere(a)} />
                  </>
                ) : (
                  <TextForm
                    key={selectedText.id}
                    item={selectedText}
                    total={total}
                    onChange={(patch) => commit((p) => patchText(p, selectedText.id, patch))}
                    onDelete={() => { commit((p) => removeText(p, selectedText.id)); setSelText(null); }}
                  />
                )}
              </div>
            )}

            {panel === "trans" && (
              <div className={s.pane}>
                <span className={s.label}>Chuyển cảnh giữa hai đoạn</span>
                {!project || project.clips.length < 2 ? (
                  <p className={s.hint}>Cần ít nhất hai đoạn. Hãy cắt video bằng nút ✂ trước, rồi quay lại đây.</p>
                ) : !selClip || project.clips[0]!.id === selClip ? (
                  <p className={s.hint}>Bấm nút <b>+</b> ở chỗ hai đoạn nối nhau trên dòng Video, hoặc chọn một đoạn (không phải đoạn đầu) để đặt chuyển cảnh từ đoạn trước vào đoạn đó.</p>
                ) : (
                  <>
                    <div className={s.chips}>
                      {TRANSITIONS.map((x) => (
                        <button key={x.kind} aria-pressed={(selectedClip?.trans?.kind ?? null) === x.kind} onClick={() => { commit((p) => setTransition(p, selClip, { kind: x.kind, dur: selectedClip?.trans?.dur ?? transDur })); }}>{x.label}</button>
                      ))}
                    </div>
                    <label className={s.field}>Thời lượng: {(selectedClip?.trans?.dur ?? transDur).toFixed(1)} giây
                      <input type="range" min={0.2} max={MAX_TRANS} step={0.1} value={selectedClip?.trans?.dur ?? transDur} onChange={(e) => { const d = Number(e.target.value); setTransDur(d); if (selectedClip?.trans) commit((p) => setTransition(p, selClip, { kind: selectedClip.trans!.kind, dur: d })); }} />
                    </label>
                    {selectedClip?.trans && overlapInto(project.clips, project.clips.findIndex((c) => c.id === selClip)) < selectedClip.trans.dur - 0.01 && (
                      <p className={s.hint}>Thời lượng đã được rút ngắn vì đoạn quá ngắn (tối đa nửa đoạn ngắn hơn trong hai đoạn kề nhau).</p>
                    )}
                    <button className={s.danger} onClick={() => commit((p) => setTransition(p, selClip, null))} disabled={!selectedClip?.trans}>Bỏ chuyển cảnh</button>
                    <p className={s.hint}>Hai đoạn chồng lên nhau trong lúc chuyển nên video ngắn đi đúng bằng thời lượng này. Xem trước chỉ hiện chỗ chuyển; hiệu ứng được dựng khi xuất video.</p>
                  </>
                )}
              </div>
            )}

            {panel === "broll" && (
              <div className={s.pane}>
                <form className={s.search} onSubmit={(e) => void searchBroll(e)}>
                  <input className={s.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm: coffee, city, sea…" maxLength={100} aria-label="Tìm B-roll" />
                  <button className={s.btn} type="submit" disabled={searching || !q.trim()}>{searching ? "…" : "Tìm"}</button>
                </form>
                {selectedBroll && brollSrc && (
                  <div className={s.field}>
                    <span>Đang chọn: {brollSrc.name}</span>
                    <div className={s.row}>
                      <label className={s.field}>Bắt đầu (giây)
                        <input className={s.input} type="number" min={0} step={0.1} value={selectedBroll.at} onChange={(e) => commit((p) => ({ ...p, broll: p.broll.map((b) => (b.id === selectedBroll.id ? { ...b, at: Math.max(0, Number(e.target.value) || 0) } : b)) }))} />
                      </label>
                      <label className={s.field}>Độ dài (giây)
                        <input className={s.input} type="number" min={0.15} step={0.1} value={selectedBroll.dur} onChange={(e) => commit((p) => ({ ...p, broll: p.broll.map((b) => (b.id === selectedBroll.id ? { ...b, dur: Math.max(0.15, Number(e.target.value) || 0.15) } : b)) }))} />
                      </label>
                    </div>
                    <button className={s.danger} onClick={() => { commit((p) => removeBroll(p, selectedBroll.id)); setSelBroll(null); }}>Bỏ B-roll này</button>
                  </div>
                )}
                <div className={s.results}>
                  {hits.map((h) => (
                    <button key={h.id} className={s.hit} data-busy={!!busy} onClick={() => void addBrollHit(h)} disabled={!project || !!busy} title="Thêm vào vạch hiện tại">
                      {h.thumb && <img src={h.thumb} alt="" loading="lazy" />}
                      <span className={s.dur}>{Math.round(h.duration)}s</span>
                      <span className={s.add}>+ Thêm</span>
                    </button>
                  ))}
                </div>
                {hits.length > 0 && <span className={s.credit}>Video từ <a href="https://pixabay.com" target="_blank" rel="noreferrer">Pixabay</a>, dùng miễn phí theo giấy phép của Pixabay.</span>}
              </div>
            )}
            {panel === "image" && (
              <div className={s.pane}>
                <span className={s.label}>Ảnh trên dải</span>
                <p className={s.hint}>Ảnh tĩnh phủ kín khung trong một khoảng thời gian. Ảnh được thêm ở vạch hiện tại.</p>
                <button className={s.btn} onClick={() => imgRef.current?.click()} disabled={!project || !!busy}>＋ Tải ảnh lên</button>
                <input ref={imgRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addImageFile(f); }} />
                {images.length === 0 && <p className={s.hint}>Chưa có ảnh nào trên dải.</p>}
                {images.map((im) => (
                  <button key={im.id} className={s.listItem} data-on={selImage === im.id} onClick={() => setSelImage(im.id)}>
                    {media[im.src]?.name ?? "Ảnh"}
                  </button>
                ))}
                {(() => {
                  const sel = images.find((x) => x.id === selImage);
                  if (!sel || !project) return null;
                  return (
                    <>
                      <div className={s.row}>
                        <label className={s.field}>Bắt đầu (giây)
                          <input className={s.input} type="number" min={0} step={0.1} value={sel.at} onChange={(e) => commit((p) => patchImage(p, sel.id, { at: Math.max(0, Number(e.target.value) || 0) }))} />
                        </label>
                        <label className={s.field}>Hiện trong (giây)
                          <input className={s.input} type="number" min={0.15} step={0.1} value={sel.dur} onChange={(e) => commit((p) => patchImage(p, sel.id, { dur: Math.max(0.15, Number(e.target.value) || 0.15) }))} />
                        </label>
                      </div>
                      <button className={s.danger} onClick={() => { commit((p) => removeImage(p, sel.id)); setSelImage(null); }}>Bỏ ảnh này</button>
                    </>
                  );
                })()}
              </div>
            )}

            {panel === "audio" && (
              <div className={s.pane}>
                <span className={s.label}>Tiếng của video</span>
                <button className={s.btn} aria-pressed={!!project?.cleanAudio} onClick={() => commit((p) => ({ ...p, cleanAudio: !p.cleanAudio }))} disabled={!project}>{project?.cleanAudio ? "✓ Đang làm sạch âm thanh" : "Làm sạch âm thanh"}</button>
                <p className={s.hint}>Khử ồn nền, bỏ tiếng ù và đưa âm lượng về mức chuẩn của YouTube, TikTok. Nghe được sau khi xuất.</p>
                <span className={s.label}>Âm thanh thêm</span>
                <p className={s.hint}>Trộn thêm vào tiếng của video (nhạc nền, hiệu ứng). Tiếng gốc của video vẫn giữ nguyên.</p>
                <button className={s.btn} onClick={() => audRef.current?.click()} disabled={!project || !!busy}>＋ Tải âm thanh lên</button>
                <input ref={audRef} type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/ogg,audio/webm,audio/aac" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addAudioFile(f); }} />
                {audio.length === 0 && <p className={s.hint}>Chưa có âm thanh nào trên dải.</p>}
                {audio.map((a) => (
                  <button key={a.id} className={s.listItem} data-on={selAudio === a.id} onClick={() => setSelAudio(a.id)}>
                    {media[a.src]?.name ?? "Âm thanh"}
                  </button>
                ))}
                {(() => {
                  const sel = audio.find((x) => x.id === selAudio);
                  if (!sel || !project) return null;
                  const srcDur = media[sel.src]?.duration ?? sel.dur;
                  return (
                    <>
                      <div className={s.row}>
                        <label className={s.field}>Bắt đầu (giây)
                          <input className={s.input} type="number" min={0} step={0.1} value={sel.at} onChange={(e) => commit((p) => patchAudio(p, sel.id, { at: Math.max(0, Number(e.target.value) || 0) }, srcDur))} />
                        </label>
                        <label className={s.field}>Độ dài (giây)
                          <input className={s.input} type="number" min={0.15} step={0.1} value={sel.dur} onChange={(e) => commit((p) => patchAudio(p, sel.id, { dur: Math.max(0.15, Number(e.target.value) || 0.15) }, srcDur))} />
                        </label>
                      </div>
                      <button className={s.danger} onClick={() => { commit((p) => removeAudio(p, sel.id)); setSelAudio(null); }}>Bỏ âm thanh này</button>
                    </>
                  );
                })()}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}


function TextForm({
  item, total, onChange, onDelete,
}: {
  item: { id: string; art?: TextArt; text: string; at: number; dur: number; pos: TextPos; size: TextSize; color: string; box: boolean; bold: boolean };
  total: number;
  onChange: (patch: Partial<Omit<typeof item, "id">>) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(item.text);
  useEffect(() => setDraft(item.text), [item.text]);
  return (
    <>
      <span className={s.label}>Nội dung</span>
      <textarea className={s.input} value={draft} maxLength={MAX_TEXT_CHARS} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== item.text && onChange({ text: draft })} />
      <div className={s.row}>
        <label className={s.field}>Bắt đầu (giây)
          <input className={s.input} type="number" min={0} max={Math.max(0, total - 0.15)} step={0.1} value={item.at} onChange={(e) => onChange({ at: Math.max(0, Number(e.target.value) || 0) })} />
        </label>
        <label className={s.field}>Hiện trong (giây)
          <input className={s.input} type="number" min={0.15} step={0.1} value={item.dur} onChange={(e) => onChange({ dur: Math.max(0.15, Number(e.target.value) || 0.15) })} />
        </label>
      </div>
      <span className={s.label}>Kiểu chữ</span>
      <div className={s.chips}>
        {TEXT_ARTS.map((a) => <button key={a.art} aria-pressed={(item.art ?? "plain") === a.art} onClick={() => onChange(a.art === "plain" ? { art: undefined, box: true } : { art: a.art, box: false, bold: true })}>{a.label}</button>)}
      </div>
      <span className={s.label}>Vị trí</span>
      <div className={s.chips}>
        {POS.map(([k, label]) => <button key={k} aria-pressed={item.pos === k} onClick={() => onChange({ pos: k })}>{label}</button>)}
      </div>
      <span className={s.label}>Cỡ chữ</span>
      <div className={s.chips}>
        {SIZE.map(([k, label]) => <button key={k} aria-pressed={item.size === k} onClick={() => onChange({ size: k })}>{label}</button>)}
      </div>
      <span className={s.label}>Màu</span>
      <div className={s.colors}>
        {TEXT_COLORS.map((c) => (
          <button key={c} className={s.color} style={{ background: c }} aria-label={c} aria-pressed={item.color === c} onClick={() => onChange({ color: c })} />
        ))}
      </div>
      <label className={s.check}><input type="checkbox" checked={item.bold} onChange={(e) => onChange({ bold: e.target.checked })} /> Chữ đậm</label>
      <label className={s.check}><input type="checkbox" checked={item.box} onChange={(e) => onChange({ box: e.target.checked })} /> Nền mờ phía sau chữ</label>
      <button className={s.danger} onClick={onDelete}>Xoá chữ này</button>
    </>
  );
}

/** Bộ chữ nghệ thuật dựng sẵn: bấm một mẫu để thêm chữ tại vạch, rồi sửa nội dung ở ô bên dưới. */
function ArtGallery({ disabled, onPick }: { disabled: boolean; onPick: (a: TextArt) => void }) {
  return (
    <>
      <span className={s.label}>Chữ nghệ thuật</span>
      <div className={s.artGrid}>
        {TEXT_ARTS.map((a) => (
          <button key={a.art} className={s.artCard} disabled={disabled} onClick={() => onPick(a.art)} title={`Thêm chữ “${a.label}” tại vạch`}>
            <span className={s.artSample} data-art={a.art} style={{ color: a.color, ["--art" as string]: a.color }}>{a.sample}</span>
            <small>{a.label}</small>
          </button>
        ))}
      </div>
    </>
  );
}
