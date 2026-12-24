/**
 * Lời thoại của video (kết quả speech-to-text) và các phép tính thuần quanh nó, dùng chung trình duyệt + máy chủ.
 * Không import gì của máy chủ. Mốc thời gian tính bằng giây.
 */
export interface TWord {
  s: number;
  e: number;
  t: string;
}
export interface TSegment {
  s: number;
  e: number;
  t: string;
}
export interface Transcript {
  v: 1;
  provider: "elevenlabs" | "openai";
  model: string;
  /** Mã ngôn ngữ nhận ra được (vi, en...). */
  language: string;
  text: string;
  segments: TSegment[];
  words: TWord[];
}

/** Giới hạn âm thanh MỖI LẦN gửi đi: 25 MB (trần của OpenAI) và 10 phút WAV 16 kHz mono (~19 MB). Video dài hơn (gói Trả phí) gửi thành nhiều khúc. */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 600;
export const STT_SAMPLE_RATE = 16000;

/** Một khúc 10 phút MP3 48 kbps là ~3,7 MB; chặn ở mức này để không nhét được file dài hơn. */
export const MAX_PART_BYTES = 4_500_000;
/** Số từ tối đa nhận từ trình duyệt (2 giờ nói rất nhanh). */
export const MAX_WORDS = 40_000;
/** Mỗi khúc nghe thêm bấy nhiêu giây ở hai đầu để từ nằm ngay chỗ chia không bị cụt; ghép lại thì bỏ phần thừa. */
const PART_OVERLAP = 3;
/** Lời thoại nghe từng khúc rồi ghép, gửi cho `analyze` thay cho âm thanh. */
export type HeardSpeech = Pick<Transcript, "provider" | "model" | "language" | "words">;

/** Khúc âm thanh: giữ các từ trong [start, end), nghe từ `from` tới `to` (giây của video). */
export interface AudioPart {
  start: number;
  end: number;
  from: number;
  to: number;
}

/** Chia video thành các khúc tối đa 10 phút, dừng ở `max` giây (hạn mức của gói). */
export function audioParts(duration: number, max: number): AudioPart[] {
  const total = Math.min(duration, max);
  const out: AudioPart[] = [];
  for (let start = 0; total - start > 1; start += MAX_AUDIO_SECONDS) {
    const end = Math.min(total, start + MAX_AUDIO_SECONDS);
    out.push({ start, end, from: Math.max(0, start - PART_OVERLAP), to: Math.min(total, end + PART_OVERLAP) });
  }
  return out;
}

/** Ghép lời thoại các khúc: dời mốc về giờ của video, từ nằm trong đoạn nghe chồng chỉ giữ ở khúc chứa điểm giữa của nó. */
export function joinParts(parts: { part: AudioPart; words: TWord[] }[]): TWord[] {
  return parts.flatMap(({ part, words }) =>
    words
      .map((w) => ({ s: w.s + part.from, e: w.e + part.from, t: w.t }))
      .filter((w) => (w.s + w.e) / 2 >= part.start && (w.s + w.e) / 2 < part.end)
      .map((w) => ({ ...w, s: Math.round(w.s * 1000) / 1000, e: Math.round(w.e * 1000) / 1000 })),
  );
}
/** Phần lời thoại đưa cho AI viết caption (đủ cho vài phút nói, giữ prompt gọn). */
export const MAX_PROMPT_TRANSCRIPT_CHARS = 6000;

const SENTENCE_END = /[.!?…。]$/;
const MAX_GAP = 0.9;
const MAX_SEGMENT_SECONDS = 7;
const MAX_SEGMENT_WORDS = 14;

/** Ghép các từ có mốc thời gian thành câu: ngắt khi hết câu, im lặng > 0,9 giây, quá 7 giây hoặc quá 14 từ. */
export function buildSegments(words: TWord[]): TSegment[] {
  const out: TSegment[] = [];
  let cur: TWord[] = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({ s: cur[0].s, e: cur[cur.length - 1].e, t: cur.map((w) => w.t).join(" ") });
    cur = [];
  };
  for (const w of words) {
    const last = cur[cur.length - 1];
    if (last && (w.s - last.e > MAX_GAP || w.e - cur[0].s > MAX_SEGMENT_SECONDS || cur.length >= MAX_SEGMENT_WORDS)) flush();
    cur.push(w);
    if (SENTENCE_END.test(w.t)) flush();
  }
  flush();
  return out;
}

/** Chữ thuần của cả lời thoại (từ các từ nếu có, không thì từ các câu). */
export function plainText(t: Pick<Transcript, "text" | "segments">): string {
  const s = t.text.trim();
  return s || t.segments.map((x) => x.t).join(" ").trim();
}

/** Lời thoại đủ để AI dùng? Dưới ~3 từ coi như không có tiếng nói (nhạc nền, tiếng ồn). */
export function hasSpeech(text: string): boolean {
  return text.trim().split(/\s+/).filter(Boolean).length >= 3;
}

/** Cắt lời thoại cho prompt: giữ phần đầu (hook thường nằm ở đầu) và phần cuối nếu quá dài. */
export function clipForPrompt(text: string, max = MAX_PROMPT_TRANSCRIPT_CHARS): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const head = Math.floor(max * 0.7);
  return `${t.slice(0, head)} […] ${t.slice(t.length - (max - head))}`;
}

/** Đọc lại Transcript từ JSON đã lưu; hỏng thì null (không ném lỗi). */
export function parseTranscript(raw: unknown): Transcript | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Transcript>;
  if (r.v !== 1 || typeof r.text !== "string" || !Array.isArray(r.segments) || !Array.isArray(r.words)) return null;
  const ok = (a: unknown[]) => a.every((x) => x && typeof (x as TWord).t === "string" && Number.isFinite((x as TWord).s) && Number.isFinite((x as TWord).e));
  if (!ok(r.segments) || !ok(r.words)) return null;
  return r as Transcript;
}
