/**
 * Trình sửa video nhanh (khi tải video lên): phần THUẦN, có test (video-edit.test.ts).
 *
 * Mô hình: một dải chính gồm các đoạn (`Clip`, mỗi đoạn là [in, out] của một file nguồn), nối liền nhau theo thứ tự; trên đó là
 * B-roll (`Broll`: video phủ kín khung trong một khoảng, KHÔNG lấy tiếng nên lời thoại của dải chính vẫn chạy) và chữ (`TextItem`).
 * Thời gian của B-roll và chữ tính theo dải chính đã ghép (giây). Mọi thứ dựng thành MỘT lệnh ffmpeg (`buildFfmpegArgs`) chạy ở
 * trình duyệt bằng ffmpeg.wasm (lib/publish/video-render.ts).
 */

export interface EditSource {
  id: string;
  /** Tên file trong bộ nhớ ffmpeg (in0.mp4...). */
  file: string;
  name: string;
  duration: number;
  width: number;
  height: number;
  /** Có luồng âm thanh không (đọc lúc xuất). Không biết = coi như không có. */
  hasAudio?: boolean;
  kind: "video" | "broll" | "image" | "audio";
}

/** Kiểu chuyển cảnh giữa hai đoạn. Mỗi kiểu ứng với một transition của bộ lọc xfade của ffmpeg. */
export type TransKind = "fade" | "fadeblack" | "fadewhite" | "slideleft" | "slideright" | "wipeleft" | "circleopen" | "zoomin";

export const TRANSITIONS: Array<{ kind: TransKind; label: string }> = [
  { kind: "fade", label: "Mờ dần" },
  { kind: "fadeblack", label: "Qua màu đen" },
  { kind: "fadewhite", label: "Qua màu trắng" },
  { kind: "slideleft", label: "Trượt sang trái" },
  { kind: "slideright", label: "Trượt sang phải" },
  { kind: "wipeleft", label: "Quét sang trái" },
  { kind: "circleopen", label: "Mở vòng tròn" },
  { kind: "zoomin", label: "Phóng to" },
];

/** Chuyển cảnh VÀO một đoạn (từ đoạn đứng trước nó). Hai đoạn chồng lên nhau `dur` giây nên dải ngắn đi đúng bấy nhiêu. */
export interface Transition {
  kind: TransKind;
  dur: number;
}

export interface Clip {
  id: string;
  src: string;
  in: number;
  out: number;
  /** Chuyển cảnh từ đoạn trước vào đoạn này (đoạn đầu tiên không có). */
  trans?: Transition;
  /** Lật ngang đoạn này. */
  flip?: boolean;
  /** Xoay đoạn này theo chiều kim đồng hồ (độ). */
  turn?: 0 | 90 | 180 | 270;
}

export interface Broll {
  id: string;
  src: string;
  /** Bắt đầu trên dải chính (giây). */
  at: number;
  dur: number;
  /** Bắt đầu lấy từ giây nào của file B-roll. */
  srcIn: number;
  /** Dòng (layer) chứa mục này; thiếu hoặc dòng đã xoá = dòng mặc định của loại. */
  lane?: string;
}

/** Ảnh tĩnh phủ kín khung trong một khoảng của dải chính (lớp Ảnh). */
export interface ImageItem {
  id: string;
  src: string;
  at: number;
  dur: number;
  lane?: string;
}

/** Âm thanh thêm vào (lớp Âm thanh): trộn với tiếng của dải chính, không thay thế nó. */
export interface AudioItem {
  id: string;
  src: string;
  at: number;
  dur: number;
  /** Bắt đầu lấy từ giây nào của file âm thanh. */
  srcIn: number;
  lane?: string;
}

export type TextPos = "top" | "middle" | "bottom";
export type TextSize = "s" | "m" | "l" | "xl";

/** Kiểu chữ nghệ thuật dựng sẵn. Bỏ trống hoặc "plain" = chữ thường (nền mờ tuỳ chọn). */
export type TextArt = "plain" | "outline" | "shadow" | "neon" | "title";

export const TEXT_ARTS: Array<{ art: TextArt; label: string; sample: string; color: string; size: TextSize; pos: TextPos }> = [
  { art: "title", label: "Tiêu đề", sample: "Tiêu đề lớn", color: "#ffffff", size: "xl", pos: "middle" },
  { art: "outline", label: "Viền chữ", sample: "Viền đậm", color: "#ffffff", size: "l", pos: "middle" },
  { art: "shadow", label: "Đổ bóng", sample: "Đổ bóng", color: "#fde047", size: "l", pos: "middle" },
  { art: "neon", label: "Neon", sample: "Neon", color: "#4ade80", size: "l", pos: "middle" },
  { art: "plain", label: "Chữ thường", sample: "Chữ thường", color: "#ffffff", size: "m", pos: "bottom" },
];

export interface TextItem {
  id: string;
  /** Kiểu chữ nghệ thuật (bỏ trống = chữ thường). */
  art?: TextArt;
  text: string;
  at: number;
  dur: number;
  pos: TextPos;
  size: TextSize;
  color: string;
  /** Nền mờ sau chữ. */
  box: boolean;
  bold: boolean;
  lane?: string;
}

export interface EditProject {
  clips: Clip[];
  broll: Broll[];
  texts: TextItem[];
  /** Có thể thiếu ở dự án cũ: coi như rỗng. */
  images?: ImageItem[];
  audio?: AudioItem[];
  /** Các dòng (layer) trên dải, TRÊN CÙNG trước; thứ tự = thứ tự chồng của hình và chữ. Thiếu = `DEFAULT_LANES`. */
  lanes?: Lane[];
}

export type LaneKind = "video" | "broll" | "image" | "text" | "audio";
export interface Lane {
  id: string;
  kind: LaneKind;
}
/** Mỗi loại luôn có một dòng mặc định (id = tên loại, không xoá được). Mặc định chữ > ảnh > B-roll > video chính. Dòng nằm DƯỚI video chính bị video che hết. */
export const DEFAULT_LANES: Lane[] = [
  { id: "text", kind: "text" },
  { id: "image", kind: "image" },
  { id: "broll", kind: "broll" },
  { id: "video", kind: "video" },
  { id: "audio", kind: "audio" },
];
export const MAX_LANES = 10;

/** Danh sách dòng đã chuẩn hoá (trên cùng trước): bỏ dòng sai/trùng, bù dòng mặc định còn thiếu ở cuối. */
export function lanesOf(p: Pick<EditProject, "lanes">): Lane[] {
  const seen = new Set<string>();
  const kinds = DEFAULT_LANES.map((l) => l.kind);
  const out = (p.lanes ?? []).filter((l) => kinds.includes(l.kind) && l.id && !seen.has(l.id) && !!seen.add(l.id));
  return [...out, ...DEFAULT_LANES.filter((l) => !seen.has(l.id))];
}

/** Các mục thuộc một dòng; mục không có dòng (hoặc dòng đã xoá/khác loại) rơi về dòng mặc định của loại. */
export function laneItems<T extends { lane?: string }>(items: T[], lane: Lane, lanes: Lane[]): T[] {
  return items.filter((x) => (x.lane && lanes.some((l) => l.id === x.lane && l.kind === lane.kind) ? x.lane : lane.kind) === lane.id);
}

/** Đưa dòng `id` tới vị trí `to` (0 = trên cùng). */
export function moveLane(p: EditProject, id: string, to: number): EditProject {
  const all = lanesOf(p);
  const lane = all.find((l) => l.id === id);
  if (!lane) return p;
  const rest = all.filter((l) => l !== lane);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, lane);
  return { ...p, lanes: rest };
}

/** Thêm một dòng mới của loại `kind` lên TRÊN CÙNG. */
export function addLane(p: EditProject, kind: LaneKind): { project: EditProject; id: string } {
  const all = lanesOf(p);
  if (all.length >= MAX_LANES) return { project: p, id: "" };
  const id = newId("l");
  return { project: { ...p, lanes: [{ id, kind }, ...all] }, id };
}

/** Xoá một dòng thêm (không xoá dòng mặc định); các mục của nó rơi về dòng mặc định. */
export function removeLane(p: EditProject, id: string): EditProject {
  if (DEFAULT_LANES.some((l) => l.id === id)) return p;
  return { ...p, lanes: lanesOf(p).filter((l) => l.id !== id) };
}

/** Đặt mục `id` (B-roll/ảnh/âm thanh/chữ) vào dòng `lane`. */
export function assignLane(p: EditProject, id: string, lane: string): EditProject {
  const set = <T extends { id: string }>(xs: T[]) => xs.map((x) => (x.id === id ? { ...x, lane } : x));
  return { ...p, broll: set(p.broll), texts: set(p.texts), images: set(p.images ?? []), audio: set(p.audio ?? []) };
}

/** Đoạn ngắn nhất giữ lại khi cắt/xoá khoảng lặng (giây). */
export const MIN_CLIP = 0.15;
export const MAX_TEXTS = 30;
export const MAX_BROLL = 20;
export const MAX_CLIPS = 300;
/** Chuyển cảnh ngắn hơn mức này coi như không có; dài nhất là nửa đoạn ngắn hơn trong hai đoạn kề nhau. */
export const MIN_TRANS = 0.1;
export const MAX_TRANS = 2;
export const MAX_IMAGES = 20;
export const MAX_AUDIO = 10;
export const MAX_TEXT_CHARS = 120;
export const TEXT_COLORS = ["#ffffff", "#ffd60a", "#19c3b1", "#2563eb", "#ff4d6d", "#14162b"];

const r3 = (n: number) => Math.round(n * 1000) / 1000;

let seq = 0;
/** Id ngắn, đủ duy nhất trong một phiên sửa. */
export const newId = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export const clipLen = (c: Clip) => Math.max(0, c.out - c.in);

/** Phần chồng (giây) giữa đoạn `i` và đoạn trước nó do chuyển cảnh; 0 nếu không có chuyển cảnh hợp lệ. */
export function overlapInto(clips: Clip[], i: number): number {
  const c = clips[i];
  const prev = clips[i - 1];
  if (!c?.trans || !prev) return 0;
  const d = Math.min(c.trans.dur, MAX_TRANS, clipLen(prev) / 2, clipLen(c) / 2);
  return d >= MIN_TRANS ? r3(d) : 0;
}

/** Chuyển cảnh mở đầu của đoạn đầu tiên (từ màu đen vào video): không làm video ngắn đi. */
export function introLen(clips: Clip[]): number {
  const c = clips[0];
  if (!c?.trans) return 0;
  const d = Math.min(c.trans.dur, MAX_TRANS, clipLen(c) / 2);
  return d >= MIN_TRANS ? r3(d) : 0;
}

/** Độ dài hiệu lực của chuyển cảnh vào đoạn `i` (đoạn đầu: chuyển cảnh mở đầu). */
export const transLen = (clips: Clip[], i: number): number => (i === 0 ? introLen(clips) : overlapInto(clips, i));

/** Mốc bắt đầu của từng đoạn trên dải chính (đã trừ phần chồng của chuyển cảnh). */
export function clipStarts(clips: Clip[]): number[] {
  const out: number[] = [];
  let t = 0;
  clips.forEach((c, i) => {
    if (i > 0) t -= overlapInto(clips, i);
    out.push(r3(t));
    t += clipLen(c);
  });
  return out;
}

export function projectDuration(p: { clips: Clip[] }): number {
  if (!p.clips.length) return 0;
  const st = clipStarts(p.clips);
  return r3(st[st.length - 1]! + clipLen(p.clips[p.clips.length - 1]!));
}

/**
 * Thời điểm `t` của dải chính rơi vào đoạn nào, và là giây nào của file nguồn. Quá cuối thì trả đoạn cuối.
 * Trong vùng chồng của chuyển cảnh, đoạn SAU được tính từ đầu vùng (xem trước không hiện hiệu ứng, chỉ khi xuất).
 */
export function locate(clips: Clip[], t: number): { index: number; clip: Clip; start: number; srcTime: number } | null {
  if (!clips.length) return null;
  const st = clipStarts(clips);
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i]!;
    const end = i + 1 < clips.length ? st[i + 1]! : st[i]! + clipLen(c);
    if (t < end || i === clips.length - 1) {
      const local = Math.min(Math.max(0, t - st[i]!), clipLen(c));
      return { index: i, clip: c, start: st[i]!, srcTime: r3(c.in + local) };
    }
  }
  return null;
}

export function emptyProject(src: EditSource): EditProject {
  return { clips: [{ id: newId("c"), src: src.id, in: 0, out: r3(src.duration) }], broll: [], texts: [], images: [], audio: [] };
}

/** Cắt đoạn đang chứa thời điểm `t` thành hai. Không cắt nếu một bên ngắn hơn MIN_CLIP. */
export function splitAt(p: EditProject, t: number): EditProject {
  const loc = locate(p.clips, t);
  if (!loc || p.clips.length >= MAX_CLIPS) return p;
  const { clip, srcTime } = loc;
  if (srcTime - clip.in < MIN_CLIP || clip.out - srcTime < MIN_CLIP) return p;
  const a: Clip = { ...clip, id: newId("c"), out: srcTime };
  const b: Clip = { ...clip, id: newId("c"), in: srcTime, trans: undefined };
  const clips = [...p.clips];
  clips.splice(loc.index, 1, a, b);
  return { ...p, clips };
}

/** Xoá một đoạn (luôn giữ lại ít nhất một đoạn), rồi kẹp B-roll/chữ vào độ dài mới. */
export function removeClip(p: EditProject, id: string): EditProject {
  if (p.clips.length <= 1) return p;
  return clampOverlays({ ...p, clips: p.clips.filter((c) => c.id !== id) });
}

export function moveClip(p: EditProject, id: string, dir: -1 | 1): EditProject {
  const i = p.clips.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= p.clips.length) return p;
  const clips = [...p.clips];
  [clips[i], clips[j]] = [clips[j]!, clips[i]!];
  return { ...p, clips };
}

/** Đổi điểm vào/ra của một đoạn, kẹp trong độ dài file nguồn và giữ tối thiểu MIN_CLIP. */
export function trimClip(p: EditProject, id: string, inSec: number, outSec: number, srcDuration: number): EditProject {
  const clips = p.clips.map((c) => {
    if (c.id !== id) return c;
    const i = Math.max(0, Math.min(inSec, srcDuration - MIN_CLIP));
    const o = Math.max(i + MIN_CLIP, Math.min(outSec, srcDuration));
    return { ...c, in: r3(i), out: r3(o) };
  });
  return clampOverlays({ ...p, clips });
}

/** Thêm cả một file (ghép video) vào cuối dải chính. */
export function appendSource(p: EditProject, src: EditSource): EditProject {
  if (p.clips.length >= MAX_CLIPS) return p;
  return { ...p, clips: [...p.clips, { id: newId("c"), src: src.id, in: 0, out: r3(src.duration) }] };
}

/** B-roll/chữ nằm ngoài độ dài mới thì bỏ; đè qua mốc cuối thì cắt bớt. */
export function clampOverlays(p: EditProject): EditProject {
  const total = projectDuration(p);
  const fit = <T extends { at: number; dur: number }>(x: T): T | null => {
    if (x.at >= total - 0.05) return null;
    return { ...x, at: r3(Math.max(0, x.at)), dur: r3(Math.min(x.dur, total - Math.max(0, x.at))) };
  };
  return {
    ...p,
    broll: p.broll.map(fit).filter((x): x is Broll => !!x && x.dur >= MIN_CLIP),
    texts: p.texts.map(fit).filter((x): x is TextItem => !!x && x.dur >= MIN_CLIP),
    images: (p.images ?? []).map(fit).filter((x): x is ImageItem => !!x && x.dur >= MIN_CLIP),
    audio: (p.audio ?? []).map(fit).filter((x): x is AudioItem => !!x && x.dur >= MIN_CLIP),
  };
}

/** Đặt (hoặc bỏ, khi `trans` null) chuyển cảnh vào một đoạn; đoạn đầu tiên thì là chuyển cảnh mở đầu (từ màu đen). */
export function setTransition(p: EditProject, id: string, trans: Transition | null): EditProject {
  const i = p.clips.findIndex((c) => c.id === id);
  if (i < 0) return p;
  const next = trans ? { kind: trans.kind, dur: r3(Math.max(MIN_TRANS, Math.min(MAX_TRANS, trans.dur))) } : undefined;
  const clips = p.clips.map((c) => (c.id === id ? { ...c, trans: next } : c));
  return clampOverlays({ ...p, clips });
}

/** Lật/xoay một đoạn. */
export function flipClip(p: EditProject, id: string): EditProject {
  return { ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, flip: !c.flip } : c)) };
}
export function turnClip(p: EditProject, id: string): EditProject {
  return { ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, turn: (((c.turn ?? 0) + 90) % 360) as 0 | 90 | 180 | 270 } : c)) };
}

/** Thêm ảnh tĩnh vào vạch hiện tại (lớp Ảnh). */
export function addImage(p: EditProject, src: EditSource, at: number, want = 3): { project: EditProject; id: string } {
  const total = projectDuration(p);
  const images = p.images ?? [];
  if (images.length >= MAX_IMAGES || total < MIN_CLIP) return { project: p, id: "" };
  const start = Math.max(0, Math.min(at, total - MIN_CLIP));
  const id = newId("i");
  const item: ImageItem = { id, src: src.id, at: r3(start), dur: r3(Math.max(MIN_CLIP, Math.min(want, total - start))) };
  return { project: { ...p, images: [...images, item] }, id };
}

/** Thêm âm thanh vào vạch hiện tại (lớp Âm thanh), dài tối đa bằng file. */
export function addAudio(p: EditProject, src: EditSource, at: number): { project: EditProject; id: string } {
  const total = projectDuration(p);
  const audio = p.audio ?? [];
  if (audio.length >= MAX_AUDIO || total < MIN_CLIP) return { project: p, id: "" };
  const start = Math.max(0, Math.min(at, total - MIN_CLIP));
  const id = newId("a");
  const dur = Math.max(MIN_CLIP, Math.min(src.duration, total - start));
  return { project: { ...p, audio: [...audio, { id, src: src.id, at: r3(start), dur: r3(dur), srcIn: 0 }] }, id };
}

export function patchImage(p: EditProject, id: string, patch: Partial<Pick<ImageItem, "at" | "dur">>): EditProject {
  return clampOverlays({ ...p, images: (p.images ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) });
}

export function patchAudio(p: EditProject, id: string, patch: Partial<Pick<AudioItem, "at" | "dur" | "srcIn">>, srcDuration: number): EditProject {
  return clampOverlays({
    ...p,
    audio: (p.audio ?? []).map((x) => {
      if (x.id !== id) return x;
      const n = { ...x, ...patch };
      n.srcIn = Math.max(0, Math.min(n.srcIn, Math.max(0, srcDuration - MIN_CLIP)));
      n.dur = Math.max(MIN_CLIP, Math.min(n.dur, srcDuration - n.srcIn));
      return n;
    }),
  });
}

export const removeImage = (p: EditProject, id: string): EditProject => ({ ...p, images: (p.images ?? []).filter((x) => x.id !== id) });
export const removeAudio = (p: EditProject, id: string): EditProject => ({ ...p, audio: (p.audio ?? []).filter((x) => x.id !== id) });

export function addText(p: EditProject, at: number, text = "Nhập chữ", art?: TextArt): { project: EditProject; id: string } {
  const total = projectDuration(p);
  const id = newId("t");
  if (p.texts.length >= MAX_TEXTS) return { project: p, id: "" };
  const start = Math.max(0, Math.min(at, total - MIN_CLIP));
  const preset = art && art !== "plain" ? TEXT_ARTS.find((a) => a.art === art) : undefined;
  const item: TextItem = preset
    ? { id, text, art, at: r3(start), dur: r3(Math.min(3, total - start)), pos: preset.pos, size: preset.size, color: preset.color, box: false, bold: true }
    : { id, text, at: r3(start), dur: r3(Math.min(3, total - start)), pos: "bottom", size: "m", color: "#ffffff", box: true, bold: true };
  return { project: { ...p, texts: [...p.texts, item] }, id };
}

export function addBroll(p: EditProject, src: EditSource, at: number, want = 4): { project: EditProject; id: string } {
  const total = projectDuration(p);
  if (p.broll.length >= MAX_BROLL || total < MIN_CLIP) return { project: p, id: "" };
  const start = Math.max(0, Math.min(at, total - MIN_CLIP));
  const dur = Math.max(MIN_CLIP, Math.min(want, src.duration, total - start));
  const id = newId("b");
  return { project: { ...p, broll: [...p.broll, { id, src: src.id, at: r3(start), dur: r3(dur), srcIn: 0 }] }, id };
}

export function patchText(p: EditProject, id: string, patch: Partial<Omit<TextItem, "id">>): EditProject {
  return clampOverlays({ ...p, texts: p.texts.map((t) => (t.id === id ? { ...t, ...patch, text: (patch.text ?? t.text).slice(0, MAX_TEXT_CHARS) } : t)) });
}

export function patchBroll(p: EditProject, id: string, patch: Partial<Pick<Broll, "at" | "dur" | "srcIn">>, srcDuration: number): EditProject {
  return clampOverlays({
    ...p,
    broll: p.broll.map((b) => {
      if (b.id !== id) return b;
      const n = { ...b, ...patch };
      n.srcIn = Math.max(0, Math.min(n.srcIn, Math.max(0, srcDuration - MIN_CLIP)));
      n.dur = Math.max(MIN_CLIP, Math.min(n.dur, srcDuration - n.srcIn));
      return n;
    }),
  });
}

export const removeText = (p: EditProject, id: string): EditProject => ({ ...p, texts: p.texts.filter((t) => t.id !== id) });
export const removeBroll = (p: EditProject, id: string): EditProject => ({ ...p, broll: p.broll.filter((b) => b.id !== id) });

/** Các mục đang hiện ở thời điểm `t`. */
export const activeAt = <T extends { at: number; dur: number }>(items: T[], t: number): T[] => items.filter((x) => t >= x.at && t < x.at + x.dur);

/** Dự án có khác video gốc không (chưa sửa gì thì tải bản gốc, khỏi xuất lại). */
export function isUntouched(p: EditProject, main: EditSource): boolean {
  return (
    p.broll.length === 0 &&
    p.texts.length === 0 &&
    (p.images ?? []).length === 0 &&
    (p.audio ?? []).length === 0 &&
    p.clips.length === 1 &&
    p.clips[0]!.src === main.id &&
    !p.clips[0]!.flip &&
    !p.clips[0]!.turn &&
    p.clips[0]!.in < 0.05 &&
    p.clips[0]!.out > main.duration - 0.05
  );
}

// ---------------------------------------------------------------------------------------------
// Xoá khoảng lặng

export interface SilenceOptions {
  /** Độ dài cửa sổ đo (giây). */
  window?: number;
  /** Khoảng lặng ngắn nhất bị xoá (giây). */
  minSilence?: number;
  /** Chừa lại mỗi bên khoảng lặng để lời nói không bị cụt (giây). */
  pad?: number;
  /** Độ nhạy: 0 (chỉ xoá chỗ thật im) … 1 (xoá cả tiếng nền nhỏ). */
  sensitivity?: number;
}

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-6));

function percentile(sorted: number[], q: number): number {
  if (!sorted.length) return -120;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))]!;
}

/**
 * Tìm khoảng lặng trong âm thanh mono: đo độ lớn (RMS, dB) từng cửa sổ, ngưỡng thích nghi theo mức nền (phân vị 10%) và mức lời nói
 * (phân vị 90%) nên hợp cả video thu to lẫn nhỏ. Trả [đầu, cuối] (giây) ĐÃ trừ phần chừa `pad` ở hai bên.
 */
export function silentRanges(samples: Float32Array, sampleRate: number, opts: SilenceOptions = {}): Array<[number, number]> {
  const win = opts.window ?? 0.03;
  const minSilence = opts.minSilence ?? 0.6;
  const pad = opts.pad ?? 0.15;
  const sens = Math.max(0, Math.min(1, opts.sensitivity ?? 0.5));
  const n = Math.max(1, Math.round(win * sampleRate));
  const levels: number[] = [];
  for (let i = 0; i < samples.length; i += n) {
    let sum = 0;
    const end = Math.min(samples.length, i + n);
    for (let j = i; j < end; j++) sum += samples[j]! * samples[j]!;
    levels.push(db(Math.sqrt(sum / Math.max(1, end - i))));
  }
  if (!levels.length) return [];
  const sorted = [...levels].sort((a, b) => a - b);
  const floor = percentile(sorted, 0.1);
  const speech = percentile(sorted, 0.9);
  // Gần như cùng một mức (im cả bài hoặc nói liên tục) thì không có gì để xoá.
  if (speech - floor < 8) return speech < -55 ? [[0, r3(samples.length / sampleRate)]] : [];
  const threshold = Math.min(-20, floor + (speech - floor) * (0.15 + 0.3 * sens));
  const out: Array<[number, number]> = [];
  let runStart = -1;
  const flush = (endIdx: number) => {
    if (runStart < 0) return;
    const a = runStart * win;
    const b = Math.min(endIdx * win, samples.length / sampleRate);
    const atStart = runStart === 0;
    const atEnd = endIdx >= levels.length;
    if (b - a >= minSilence) {
      const s = atStart ? 0 : a + pad;
      const e = atEnd ? b : b - pad;
      if (e - s >= MIN_CLIP) out.push([r3(s), r3(e)]);
    }
    runStart = -1;
  };
  for (let i = 0; i < levels.length; i++) {
    if (levels[i]! < threshold) {
      if (runStart < 0) runStart = i;
    } else flush(i);
  }
  flush(levels.length);
  return out;
}

/** Bỏ các khoảng (giây của file nguồn `srcId`) khỏi những đoạn dùng file đó; mảnh ngắn hơn MIN_CLIP bị bỏ. */
export function removeRanges(p: EditProject, srcId: string, ranges: Array<[number, number]>): EditProject {
  if (!ranges.length) return p;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const clips: Clip[] = [];
  for (const c of p.clips) {
    if (c.src !== srcId) {
      clips.push(c);
      continue;
    }
    let cur = c.in;
    const first = clips.length;
    for (const [a, b] of sorted) {
      if (b <= cur || a >= c.out) continue;
      if (a - cur >= MIN_CLIP) clips.push({ ...c, id: newId("c"), in: r3(cur), out: r3(a) });
      cur = Math.max(cur, b);
    }
    if (c.out - cur >= MIN_CLIP) clips.push({ ...c, id: newId("c"), in: r3(cur), out: r3(c.out) });
    // Chuyển cảnh vào đoạn gốc chỉ còn ở mảnh đầu tiên.
    for (let k = first + 1; k < clips.length; k++) clips[k] = { ...clips[k]!, trans: undefined };
  }
  if (!clips.length || clips.length > MAX_CLIPS) return p;
  return clampOverlays({ ...p, clips });
}

// ---------------------------------------------------------------------------------------------
// Xuất bằng ffmpeg

export const EDIT_FONT = "Noto Sans";

const assTime = (sec: number) => {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};

/** "#rrggbb" → "&H00BBGGRR" (màu ASS), alpha 00 = đục. */
export function assColor(hex: string, alpha = 0): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? m[1]! : "ffffff";
  const a = Math.max(0, Math.min(255, Math.round(alpha))).toString(16).padStart(2, "0");
  return `&H${a}${v.slice(4, 6)}${v.slice(2, 4)}${v.slice(0, 2)}`.toUpperCase();
}

/** Cỡ chữ theo cạnh ngắn của khung (giống phụ đề): nhỏ 5,5%, vừa 7,5%, lớn 10%. */
export function textPx(size: TextSize, w: number, h: number): number {
  const k = size === "s" ? 0.055 : size === "xl" ? 0.13 : size === "l" ? 0.1 : 0.075;
  return Math.max(12, Math.round(Math.min(w, h) * k));
}

const escAss = (t: string) =>
  t
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/[{}]/g, (c) => (c === "{" ? "(" : ")"))
    .trim();

/** File ASS cho các lớp chữ (mỗi lớp một Style riêng: vị trí, cỡ, màu, nền). */
export function textsToAss(texts: TextItem[], w: number, h: number, font = EDIT_FONT): string {
  const align: Record<TextPos, number> = { top: 8, middle: 5, bottom: 2 };
  const styles = texts.map((t, i) => {
    const px = textPx(t.size, w, h);
    const outline = t.box ? Math.round(px * 0.35) : Math.max(1, Math.round(px * 0.08));
    const border = t.box ? 3 : 1;
    const back = t.box ? assColor("#000000", 0x60) : assColor("#000000", 0x80);
    const outlineColor = t.box ? assColor("#000000", 0x60) : assColor("#000000", 0);
    const margin = Math.round(h * 0.08);
    const art = t.art && t.art !== "plain" ? t.art : null;
    if (art) {
      // Chữ nghệ thuật: không dùng khung nền, viền/bóng/phát sáng theo từng kiểu.
      const big = art === "title" ? Math.round(px * 1.15) : px;
      const o = art === "outline" ? Math.max(2, Math.round(px * 0.14)) : art === "title" ? Math.max(2, Math.round(px * 0.1)) : art === "neon" ? Math.max(2, Math.round(px * 0.07)) : 0;
      const sh = art === "shadow" ? Math.max(2, Math.round(px * 0.1)) : art === "title" ? Math.max(1, Math.round(px * 0.06)) : 0;
      const primary = art === "neon" ? assColor("#ffffff") : assColor(t.color);
      const oc = art === "neon" ? assColor(t.color) : assColor("#000000");
      const bc = art === "shadow" ? assColor("#000000", 0x40) : assColor("#000000", 0x60);
      return `Style: T${i},${font},${big},${primary},${primary},${oc},${bc},-1,0,0,0,100,100,0,0,1,${o},${sh},${align[t.pos]},${Math.round(w * 0.06)},${Math.round(w * 0.06)},${margin},1`;
    }
    return `Style: T${i},${font},${px},${assColor(t.color)},${assColor(t.color)},${outlineColor},${back},${t.bold ? -1 : 0},0,0,0,100,100,0,0,${border},${outline},0,${align[t.pos]},${Math.round(w * 0.06)},${Math.round(w * 0.06)},${margin},1`;
  });
  const events = texts.map((t, i) => {
    const glow = t.art === "neon" ? `{\\blur${Math.max(2, Math.round(textPx(t.size, w, h) * 0.12))}}` : "";
    return `Dialogue: 0,${assTime(t.at)},${assTime(t.at + t.dur)},T${i},,0,0,0,,${glow}${escAss(t.text).replace(/\n/g, "\\N")}`;
  });
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...styles,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");
}

export type EditQuality = "fast" | "keep";

/** Kích thước đầu ra: theo video đầu tiên của dải chính, số chẵn; `fast` hạ cạnh ngắn xuống tối đa 720. */
export function renderSize(w: number, h: number, q: EditQuality): { w: number; h: number } {
  const scale = q === "fast" ? Math.min(1, 720 / Math.max(1, Math.min(w, h))) : Math.min(1, 1920 / Math.max(1, Math.max(w, h)));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { w: even(w), h: even(h) };
}

export const FPS = 30;
const sec = (n: number) => String(r3(n));

/** Bộ lọc lật/xoay của một đoạn (trước khi co về khung). */
export function turnFilters(c: Clip): string {
  const parts: string[] = [];
  if (c.flip) parts.push("hflip");
  if (c.turn === 90) parts.push("transpose=1");
  if (c.turn === 180) parts.push("transpose=1", "transpose=1");
  if (c.turn === 270) parts.push("transpose=2");
  return parts.length ? parts.join(",") + "," : "";
}

/**
 * Lệnh ffmpeg cho cả dự án. Mỗi đoạn (và mỗi B-roll) là một đầu vào riêng với `-ss/-t` trước `-i` (tua nhanh, chính xác), nên
 * không phải giải mã lại từ đầu file. Đoạn của file không có tiếng được bù im lặng để nối tiếng không bị lệch.
 */
export function buildFfmpegArgs(
  p: EditProject,
  sources: Record<string, EditSource>,
  out: { w: number; h: number },
  opts: { /** id dòng chữ → file .ass của dòng đó. */ assFiles?: Record<string, string>; output?: string; crf?: number } = {},
): string[] {
  const { w, h } = out;
  const args: string[] = ["-hide_banner", "-y"];
  const graph: string[] = [];
  let input = 0;
  const pieces: string[] = [];
  p.clips.forEach((c, i) => {
    const src = sources[c.src];
    if (!src) throw new Error(`missing source ${c.src}`);
    const d = clipLen(c);
    args.push("-ss", sec(c.in), "-t", sec(d), "-i", src.file);
    const k = input++;
    graph.push(`[${k}:v]setpts=PTS-STARTPTS,${turnFilters(c)}scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FPS},format=yuv420p[v${i}]`);
    if (src.hasAudio) graph.push(`[${k}:a]asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=end=${sec(d)}[a${i}]`);
    else graph.push(`anullsrc=channel_layout=stereo:sample_rate=44100,atrim=end=${sec(d)}[a${i}]`);
    pieces.push(`[v${i}][a${i}]`);
  });
  const over = p.clips.map((_, i) => overlapInto(p.clips, i));
  if (over.every((d) => d === 0)) {
    graph.push(`${pieces.join("")}concat=n=${p.clips.length}:v=1:a=1[vc][ac]`);
  } else {
    // Có chuyển cảnh: nối từng đoạn một. Nối thẳng bằng concat, có chuyển cảnh thì xfade (hình) + acrossfade (tiếng).
    let cv = "v0";
    let ca = "a0";
    let dur = clipLen(p.clips[0]!);
    for (let i = 1; i < p.clips.length; i++) {
      const c = p.clips[i]!;
      const d = over[i]!;
      const nv = `cv${i}`;
      const na = `ca${i}`;
      if (d > 0) {
        graph.push(`[${cv}][v${i}]xfade=transition=${c.trans!.kind}:duration=${sec(d)}:offset=${sec(dur - d)}[${nv}]`);
        graph.push(`[${ca}][a${i}]acrossfade=d=${sec(d)}[${na}]`);
        dur += clipLen(c) - d;
      } else {
        graph.push(`[${cv}][${ca}][v${i}][a${i}]concat=n=2:v=1:a=1[${nv}][${na}]`);
        dur += clipLen(c);
      }
      cv = nv;
      ca = na;
    }
    graph.push(`[${cv}]null[vc]`, `[${ca}]anull[ac]`);
  }
  let last = "vc";
  // Chuyển cảnh mở đầu: xfade từ một khung đen cùng cỡ vào video (offset 0), tổng độ dài không đổi.
  const intro = introLen(p.clips);
  if (intro > 0) {
    graph.push(`color=c=black:s=${w}x${h}:r=${FPS}:d=${sec(intro)},format=yuv420p,settb=AVTB[blk]`);
    graph.push(`[vc]settb=AVTB[vcb]`);
    graph.push(`[blk][vcb]xfade=transition=${p.clips[0]!.trans!.kind}:duration=${sec(intro)}:offset=0[vi]`);
    last = "vi";
  }
  const lanes = lanesOf(p);
  let bi = 0;
  let ii = 0;
  const addBroll = (items: Broll[]) => items.forEach((b) => {
    const j = bi++;
    const src = sources[b.src];
    if (!src) throw new Error(`missing source ${b.src}`);
    args.push("-ss", sec(b.srcIn), "-t", sec(b.dur), "-i", src.file);
    const k = input++;
    graph.push(`[${k}:v]setpts=PTS-STARTPTS+${sec(b.at)}/TB,scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${FPS},format=yuv420p[b${j}]`);
    graph.push(`[${last}][b${j}]overlay=0:0:enable='between(t,${sec(b.at)},${sec(b.at + b.dur)})':eof_action=pass[o${j}]`);
    last = `o${j}`;
  });
  const addImages = (items: ImageItem[]) => items.forEach((im) => {
    const j = ii++;
    const src = sources[im.src];
    if (!src) throw new Error(`missing source ${im.src}`);
    args.push("-loop", "1", "-framerate", String(FPS), "-t", sec(im.dur), "-i", src.file);
    const k = input++;
    graph.push(`[${k}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${FPS},format=yuv420p,setpts=PTS-STARTPTS+${sec(im.at)}/TB[im${j}]`);
    graph.push(`[${last}][im${j}]overlay=0:0:enable='between(t,${sec(im.at)},${sec(im.at + im.dur)})':eof_action=pass[oi${j}]`);
    last = `oi${j}`;
  });
  // Dòng dưới cùng phủ trước, dòng trên cùng phủ sau; mỗi dòng chữ là một lần in ass riêng đúng chỗ trong chuỗi.
  let covered = true; // dòng dưới video chính bị che, không dựng
  [...lanes].reverse().forEach((lane, n) => {
    if (lane.kind === "video") covered = false;
    else if (covered) return;
    else if (lane.kind === "broll") addBroll(laneItems(p.broll, lane, lanes));
    else if (lane.kind === "image") addImages(laneItems(p.images ?? [], lane, lanes));
    else if (lane.kind === "text" && opts.assFiles?.[lane.id] && laneItems(p.texts, lane, lanes).length) {
      graph.push(`[${last}]ass=${opts.assFiles[lane.id]}:fontsdir=/fonts[vt${n}]`);
      last = `vt${n}`;
    }
  });
  // Âm thanh thêm: trễ đến đúng vạch rồi trộn vào tiếng của dải chính (normalize=0 để không làm nhỏ tiếng gốc).
  let alast = "ac";
  const audio = p.audio ?? [];
  if (audio.length) {
    const mixIn = ["[ac]"];
    audio.forEach((a, j) => {
      const src = sources[a.src];
      if (!src) throw new Error(`missing source ${a.src}`);
      args.push("-ss", sec(a.srcIn), "-t", sec(a.dur), "-i", src.file);
      const k = input++;
      graph.push(`[${k}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=end=${sec(a.dur)},asetpts=PTS-STARTPTS,adelay=${Math.round(a.at * 1000)}:all=1[ax${j}]`);
      mixIn.push(`[ax${j}]`);
    });
    graph.push(`${mixIn.join("")}amix=inputs=${mixIn.length}:duration=first:dropout_transition=0:normalize=0[am]`);
    alast = "am";
  }
  args.push(
    "-filter_complex", graph.join(";"),
    "-map", `[${last}]`, "-map", `[${alast}]`,
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", String(opts.crf ?? 26), "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    opts.output ?? "out.mp4",
  );
  return args;
}

/** Đọc từ nhật ký `ffmpeg -i <file>`: có luồng âm thanh không. */
export const logHasAudio = (log: string): boolean => /Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?: Audio:/.test(log);

/** "1:05.3" / "65.3" / "65,3" → giây. */
export function parseTime(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const parts = t.split(":");
  if (parts.length > 3 || parts.some((x) => !/^\d+(\.\d+)?$/.test(x))) return null;
  return r3(parts.reduce((acc, x) => acc * 60 + Number(x), 0));
}

export function fmtTime(sec: number, tenths = true): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${(tenths ? rest.toFixed(1) : String(Math.floor(rest))).padStart(tenths ? 4 : 2, "0")}`;
}
