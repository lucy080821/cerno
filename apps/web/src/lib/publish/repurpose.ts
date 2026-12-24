import { linesFromTranscript, type SubLine } from "./subtitles";
import type { TSegment, TWord } from "./transcript";
import type { TextItem } from "./video-edit";

/** Một Short AI đề xuất: đoạn [start, end] (giây) của video gốc. */
export interface RepurposeClip {
  start: number;
  end: number;
  title: string;
  reason: string;
}

export const SHORT_MIN_SEC = 10;
export const SHORT_MAX_SEC = 90;
export const MAX_SHORTS = 8;
/** Video ngắn hơn mức này không đáng tách. */
export const MIN_SOURCE_SEC = 45;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Lời thoại dạng "[phút:giây] câu" cho lời nhắc. `max` mặc định đủ cho video 2 giờ; máy chủ AI tự host nhận ít hơn (`promptBudget`). */
export function transcriptForPrompt(segments: TSegment[], max = 120_000): string {
  return segments.map((g) => `[${mmss(g.s)}] ${g.t.trim()}`).join("\n").slice(0, max);
}

/** Kiểm đầu ra của AI: ép trong video, đoạn dài 10–90 giây (dài hơn thì cắt bớt), bỏ đoạn chồng nhau, tối đa 8, sắp theo thời gian. */
export function parseSuggestions(raw: unknown, duration: number): RepurposeClip[] {
  const list = (raw as { clips?: unknown } | null)?.clips;
  if (!Array.isArray(list)) return [];
  const out: RepurposeClip[] = [];
  for (const c of list) {
    const o = c as Record<string, unknown>;
    const start = Math.max(0, Number(o.start));
    let end = Math.min(duration, Number(o.end));
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    end = Math.min(end, start + SHORT_MAX_SEC);
    if (end - start < SHORT_MIN_SEC) continue;
    out.push({ start: Math.round(start * 10) / 10, end: Math.round(end * 10) / 10, title: String(o.title ?? "").trim().slice(0, 80), reason: String(o.reason ?? "").trim().slice(0, 300) });
  }
  out.sort((a, b) => a.start - b.start);
  const kept: RepurposeClip[] = [];
  for (const c of out) if (!kept.length || c.start >= kept[kept.length - 1]!.end) kept.push(c);
  return kept.slice(0, MAX_SHORTS);
}

/** Dấu Cerno ở đầu Short của lượt dùng thử. */
export const watermark = (dur: number): TextItem => ({ id: "wm", text: "Làm bằng Cerno · cerno.cloud", at: 0, dur, pos: "top", size: "s", color: "#ffffff", box: false, bold: true });

/** Phụ đề của một Short: lời thoại trong [start, end] dời về 0 (câu lẫn mốc từng từ), để in thẳng vào video khi xuất. */
export function shortSubs(segments: TSegment[], words: TWord[], start: number, end: number): { lines: SubLine[]; words: TWord[] } {
  const cut = (list: TSegment[]) => list.filter((g) => g.e > start && g.s < end).map((g) => ({ s: Math.max(0, g.s - start), e: Math.min(end, g.e) - start, t: g.t }));
  return { lines: linesFromTranscript(cut(segments), 18, end - start).filter((l) => l.e - l.s >= 0.2), words: cut(words) };
}
