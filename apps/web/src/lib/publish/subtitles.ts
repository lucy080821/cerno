/**
 * Phụ đề in vào video: kiểu dữ liệu, dựng dòng từ lời thoại, xuất .srt và .ass. Hàm thuần, dùng chung trình duyệt + máy chủ.
 * Mốc thời gian tính bằng giây. Cách đo cỡ chữ/lề (`styleMetrics`) dùng CHUNG cho bản xem trước và file .ass nên hai bên khớp nhau.
 */
import { z } from "zod";
import type { TSegment, TWord } from "./transcript";

/** Đủ cho video 2 giờ nói liên tục. */
export const MAX_SUB_LINES = 4000;
export const MAX_SUB_CHARS = 200;
/** Tên font nhúng trong ass (khớp file NotoSans-*.ttf nạp vào ffmpeg). */
export const SUB_FONT = "Noto Sans";

export const SubLine = z.object({
  s: z.number().min(0).max(24 * 3600),
  e: z.number().min(0).max(24 * 3600),
  t: z.string().max(MAX_SUB_CHARS),
});
export type SubLine = z.infer<typeof SubLine>;

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const SubStyle = z.object({
  position: z.enum(["top", "middle", "bottom"]).default("bottom"),
  size: z.enum(["s", "m", "l"]).default("m"),
  color: Hex.default("#ffffff"),
  box: z.boolean().default(false),
  bold: z.boolean().default(true),
  /** Màu của từ ĐANG NÓI (chữ nhảy màu theo lời); null = tắt. */
  highlight: Hex.nullable().default(null),
});
export type SubStyle = z.infer<typeof SubStyle>;
export const DEFAULT_SUB_STYLE: SubStyle = { position: "bottom", size: "m", color: "#ffffff", box: false, bold: true, highlight: null };

/** Mẫu phụ đề dựng sẵn: đổi mọi thứ trừ vị trí. */
export const SUB_PRESETS: { id: string; label: string; style: Omit<SubStyle, "position"> }[] = [
  { id: "classic", label: "Chữ trắng", style: { size: "m", color: "#ffffff", box: false, bold: true, highlight: null } },
  { id: "pop", label: "Nhảy vàng", style: { size: "l", color: "#ffffff", box: false, bold: true, highlight: "#ffe14d" } },
  { id: "mint", label: "Nhảy xanh", style: { size: "l", color: "#ffffff", box: false, bold: true, highlight: "#7cf0e3" } },
  { id: "sun", label: "Vàng hồng", style: { size: "l", color: "#ffe14d", box: false, bold: true, highlight: "#ff9bd0" } },
  { id: "block", label: "Khối đen", style: { size: "m", color: "#ffffff", box: true, bold: true, highlight: "#ffe14d" } },
];

/** Ngôn ngữ dịch phụ đề được. */
export const SUB_LANGS = {
  en: "Tiếng Anh",
  vi: "Tiếng Việt",
  zh: "Tiếng Trung giản thể",
  ja: "Tiếng Nhật",
  ko: "Tiếng Hàn",
  th: "Tiếng Thái",
  id: "Tiếng Indonesia",
  es: "Tiếng Tây Ban Nha",
  fr: "Tiếng Pháp",
} as const;
export type SubLang = keyof typeof SUB_LANGS;

/** Font in vào video (Noto Sans) không có chữ Trung, Nhật, Hàn, Thái: in ra sẽ thành ô vuông, nên chỉ tải .srt được. */
export const canBurn = (lines: { t: string }[]): boolean => !lines.some((l) => /[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(l.t));

export const SubtitleDoc = z.object({
  v: z.literal(1),
  lines: z.array(SubLine).max(MAX_SUB_LINES),
  style: SubStyle,
});
export type SubtitleDoc = z.infer<typeof SubtitleDoc>;

export function parseSubtitleDoc(raw: unknown): SubtitleDoc | null {
  const r = SubtitleDoc.safeParse(raw);
  return r.success ? r.data : null;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Xuống dòng theo khoảng trắng, mỗi dòng tối đa `max` ký tự (từ dài hơn `max` giữ nguyên một dòng). */
export function wrapText(text: string, max: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && (cur + " " + w).length > max) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Số ký tự mỗi dòng hợp lý: video dọc hẹp hơn video ngang. */
export const lineChars = (w: number, h: number) => (h > w ? 26 : 40);

/**
 * Dựng dòng phụ đề từ các câu của lời thoại: câu dài hơn 2 dòng được tách tại khoảng trắng, thời gian chia theo số ký tự.
 * Kết quả đã sắp xếp, không chồng nhau.
 */
export function linesFromTranscript(segments: TSegment[], chars = 26, duration?: number): SubLine[] {
  const cap = chars * 2;
  const out: SubLine[] = [];
  for (const seg of segments) {
    const text = seg.t.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (text.length <= cap) {
      out.push({ s: seg.s, e: seg.e, t: text });
      continue;
    }
    // Tách theo từ thành các khúc ≤ cap ký tự, chia đều thời gian theo độ dài.
    const pieces: string[] = [];
    let cur = "";
    for (const w of text.split(" ")) {
      if (cur && (cur + " " + w).length > cap) {
        pieces.push(cur);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) pieces.push(cur);
    const total = pieces.reduce((n, p) => n + p.length, 0) || 1;
    const span = Math.max(seg.e - seg.s, 0.3 * pieces.length);
    let t0 = seg.s;
    for (const p of pieces) {
      const dur = (span * p.length) / total;
      out.push({ s: r3(t0), e: r3(t0 + dur), t: p });
      t0 += dur;
    }
  }
  return normalizeLines(out, duration);
}

const MIN_LINE_SECONDS = 0.3;

/** Sắp xếp theo thời gian, bỏ dòng trống, kẹp trong video, đảm bảo e > s và không chồng nhau. */
export function normalizeLines(lines: SubLine[], duration?: number): SubLine[] {
  const cap = duration && duration > 0 ? duration : Infinity;
  const sorted = lines
    .map((l) => ({ s: Math.max(0, l.s), e: Math.max(0, l.e), t: l.t.replace(/[ \t]+/g, " ").trim() }))
    .filter((l) => l.t && l.s < cap)
    .sort((a, b) => a.s - b.s || a.e - b.e);
  const out: SubLine[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const l = { ...sorted[i] };
    l.e = Math.min(Math.max(l.e, l.s + MIN_LINE_SECONDS), cap);
    const next = sorted[i + 1];
    if (next && l.e > next.s) l.e = Math.max(next.s, l.s + 0.1);
    if (l.e <= l.s) continue;
    out.push({ s: r3(l.s), e: r3(l.e), t: l.t });
  }
  return out.slice(0, MAX_SUB_LINES);
}

/** Dòng đang hiện ở thời điểm `t` (giây), hoặc null. */
export function activeLine(lines: SubLine[], t: number): SubLine | null {
  return lines.find((l) => t >= l.s && t < l.e) ?? null;
}

/** Từ trần (thường hoá, bỏ dấu câu) để so khớp. */
export const bareWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Lời thoại lệch với giờ của dòng quá mức này thì coi như người dùng đã tự đặt giờ. */
const MAX_DRIFT = 2;

/**
 * Lúc bắt đầu của từng từ trong dòng. Chữ còn đúng lời thoại thì lấy mốc thật của từ (`words`); đã sửa chữ hoặc dời giờ thì chia theo độ dài từ.
 * Từ đầu luôn bắt đầu cùng dòng để không có lúc nào thiếu chữ.
 */
export function wordStarts(line: SubLine, words: TWord[]): number[] {
  const toks = line.t.split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const want = toks.map(bareWord);
  let best = -1;
  for (let i = 0; i + toks.length <= words.length; i++) {
    const gap = Math.abs(words[i]!.s - line.s);
    if (gap > MAX_DRIFT || (best >= 0 && gap >= Math.abs(words[best]!.s - line.s))) continue;
    if (want.every((t, k) => bareWord(words[i + k]!.t) === t)) best = i;
  }
  if (best >= 0) return toks.map((_, k) => (k === 0 ? line.s : Math.min(line.e, Math.max(line.s, words[best + k]!.s))));
  const total = toks.reduce((n, t) => n + t.length, 0);
  let at = line.s;
  return toks.map((t) => {
    const s = at;
    at += ((line.e - line.s) * t.length) / total;
    return r3(s);
  });
}

/** Từ đang nói (chỉ số trong dòng) ở thời điểm `t`. */
export const activeWord = (starts: number[], t: number): number => Math.max(0, starts.findLastIndex((s) => s <= t));

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export function srtTime(sec: number): string {
  const ms = Math.round(Math.max(0, sec) * 1000);
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function assTime(sec: number): string {
  const cs = Math.round(Math.max(0, sec) * 100);
  return `${Math.floor(cs / 360000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
}

/** File .srt (chữ thuần, dùng được ở mọi trình phát và trang đăng bài). */
export function toSrt(lines: SubLine[], chars = 26): string {
  return (
    normalizeLines(lines)
      .map((l, i) => `${i + 1}\n${srtTime(l.s)} --> ${srtTime(l.e)}\n${wrapText(l.t, chars).join("\n")}\n`)
      .join("\n")
  );
}

export interface StyleMetrics {
  /** Cỡ chữ, lề dưới/trên, lề hai bên, viền: theo pixel của khung video có kích thước w×h. */
  fontPx: number;
  marginV: number;
  marginH: number;
  outlinePx: number;
  /** Số ký tự tối đa mỗi dòng. */
  chars: number;
  /** Vị trí ASS numpad: 2 dưới giữa, 5 giữa, 8 trên giữa. */
  alignment: 2 | 5 | 8;
}

const SIZE_FRACTION = { s: 0.05, m: 0.065, l: 0.08 } as const;

/** Đo cỡ chữ và lề theo kích thước khung: cỡ chữ theo cạnh NGẮN (video dọc và ngang cùng đọc được). */
export function styleMetrics(style: SubStyle, w: number, h: number): StyleMetrics {
  const unit = Math.min(w, h);
  const fontPx = Math.round(unit * SIZE_FRACTION[style.size]);
  const portrait = h > w;
  const bottomFrac = portrait ? 0.14 : 0.07; // video dọc chừa chỗ cho nút và chữ của ứng dụng ở đáy
  const topFrac = portrait ? 0.12 : 0.06;
  return {
    fontPx,
    marginV: Math.round(h * (style.position === "bottom" ? bottomFrac : style.position === "top" ? topFrac : 0)),
    marginH: Math.round(w * 0.06),
    outlinePx: Math.max(1, Math.round(fontPx * (style.box ? 0.22 : 0.07))),
    chars: lineChars(w, h),
    alignment: style.position === "bottom" ? 2 : style.position === "top" ? 8 : 5,
  };
}

/** `#rrggbb` + độ trong suốt (0 = đặc, 255 = trong suốt) → màu ASS `&HAABBGGRR`. */
export function assColor(hex: string, alpha = 0): string {
  const m = /^#?([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex);
  const [r, g, b] = m ? [m[1], m[2], m[3]] : ["ff", "ff", "ff"];
  return `&H${alpha.toString(16).toUpperCase().padStart(2, "0")}${b}${g}${r}`.toUpperCase();
}

/** Thoát chữ cho dòng Dialogue: bỏ ngoặc nhọn (mở khối lệnh), đổi xuống dòng thành \N. */
export function assText(text: string, chars: number): string {
  return wrapText(text.replace(/[{}]/g, ""), chars)
    .map((l) => l.replace(/\\/g, "／"))
    .join("\\N");
}

/** File .ass cho video w×h: ffmpeg `ass=` in thẳng vào hình. Font nhúng phải có trong `fontsdir`. */
export function toAss(lines: SubLine[], style: SubStyle, w: number, h: number, font = SUB_FONT, words: TWord[] = []): string {
  const m = styleMetrics(style, w, h);
  // BorderStyle 3 = khung nền đặc (màu lấy từ OutlineColour), 1 = viền chữ + bóng nhẹ.
  const border = style.box ? 3 : 1;
  const outline = style.box ? assColor("#000000", 0x33) : assColor("#000000", 0);
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${font},${m.fontPx},${assColor(style.color)},${assColor(style.color)},${outline},${assColor("#000000", 0x80)},${style.bold ? -1 : 0},0,0,0,100,100,0,0,${border},${m.outlinePx},${style.box ? 0 : 1},${m.alignment},${m.marginH},${m.marginH},${m.marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const row = (s: number, e: number, text: string) => `Dialogue: 0,${assTime(s)},${assTime(e)},Default,,0,0,0,,${text}`;
  const events = normalizeLines(lines).flatMap((l) => {
    if (!style.highlight) return [row(l.s, l.e, assText(l.t, m.chars))];
    // Mỗi từ một sự kiện: cả dòng giữ nguyên chỗ, chỉ từ đang nói đổi màu.
    const on = `{\\1c&H${assColor(style.highlight).slice(4)}&}`;
    const rows = assText(l.t, m.chars).split("\\N").map((r) => r.split(" "));
    const starts = wordStarts({ ...l, t: rows.flat().join(" ") }, words);
    return starts.flatMap((s, k) => {
      const e = starts[k + 1] ?? l.e;
      if (assTime(s) === assTime(e)) return [];
      let i = 0;
      return [row(s, e, rows.map((r) => r.map((t) => (i++ === k ? `${on}${t}{\\r}` : t)).join(" ")).join("\\N"))];
    });
  });
  return [...header, ...events, ""].join("\n");
}

/** 75.5 → "1:15.5" (một chữ số thập phân). */
export function fmtClock(sec: number): string {
  const t = Math.max(0, Math.round(sec * 10) / 10);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

/** "1:15.5", "75.5" hoặc "1:15" → giây. Không đọc được thì null. */
export function parseClock(text: string): number | null {
  const m = /^\s*(?:(\d{1,3}):)?(\d{1,3}(?:[.,]\d{1,3})?)\s*$/.exec(text);
  if (!m) return null;
  const sec = Number(m[2].replace(",", "."));
  const v = (m[1] ? Number(m[1]) * 60 : 0) + sec;
  return Number.isFinite(v) ? v : null;
}
