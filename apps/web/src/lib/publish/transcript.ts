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

/** Giới hạn âm thanh gửi đi: 25 MB (trần của OpenAI) và 10 phút WAV 16 kHz mono (~19 MB). */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 600;
export const STT_SAMPLE_RATE = 16000;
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

/** Từ điển thuật ngữ: mỗi dòng "Đúng" hoặc "sai1, sai2 => Đúng". Tối đa 50 dòng, mỗi dòng ≤ 120 ký tự. */
export const MAX_GLOSSARY_CHARS = 2000;
const GLOSSARY_SPAN = 4;

const squash = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]/g, "");

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Sửa thuật ngữ trong lời thoại theo từ điển của người dùng (chạy sau khi nhận dạng, không gọi AI).
 * Dòng "sai => Đúng" khớp đúng chữ (bỏ dấu, hoa thường); dòng chỉ có "Đúng" khớp gần đúng (lệch ≤ 1–2 ký tự, từ ≥ 5 ký tự).
 * shortcut: chỉ so khớp theo chữ viết, không nghe âm, nên cách đọc lạ ("cu bơ nét") phải khai báo dạng "sai => Đúng".
 */
export function applyGlossary(t: Transcript, glossary: string): Transcript {
  const rules: { from: string[]; to: string }[] = [];
  for (const line of glossary.split(/\r?\n/).slice(0, 50)) {
    const [l, r] = line.includes("=>") ? line.split("=>", 2) : ["", line];
    const to = r.trim().slice(0, 120);
    if (!to) continue;
    rules.push({ from: l.split(",").map(squash).filter(Boolean), to });
  }
  if (!rules.length || !t.words.length) return t;
  const words: TWord[] = [];
  let changed = false;
  for (let i = 0; i < t.words.length; ) {
    let hit: { n: number; to: string } | null = null;
    for (let n = Math.min(GLOSSARY_SPAN, t.words.length - i); n >= 1 && !hit; n--) {
      const key = squash(t.words.slice(i, i + n).map((w) => w.t).join(""));
      if (!key) continue;
      for (const r of rules) {
        const goal = squash(r.to);
        const fuzzy = goal.length >= 5 && distance(key, goal) <= (goal.length >= 10 ? 2 : 1);
        if (r.from.includes(key) || key === goal || fuzzy) {
          hit = { n, to: r.to };
          break;
        }
      }
    }
    if (!hit) {
      words.push(t.words[i++]);
      continue;
    }
    const first = t.words[i];
    const last = t.words[i + hit.n - 1];
    const pre = /^[^\p{L}\p{N}]*/u.exec(first.t)?.[0] ?? "";
    const post = /[^\p{L}\p{N}]*$/u.exec(last.t)?.[0] ?? "";
    const t2 = `${pre}${hit.to}${post}`;
    if (hit.n > 1 || t2 !== first.t) changed = true;
    words.push({ s: first.s, e: last.e, t: t2 });
    i += hit.n;
  }
  if (!changed) return t;
  const segments = buildSegments(words);
  return { ...t, words, segments, text: segments.map((x) => x.t).join(" ") };
}

export interface TermSuggestion {
  wrong: string;
  right: string;
}

/** Giữ gợi ý hợp lệ: "wrong" phải có NGUYÊN VĂN trong lời thoại (chặn AI bịa), khác "right", không trùng. */
export function keepSuggestions(text: string, list: TermSuggestion[], max = 8): TermSuggestion[] {
  const hay = text.toLowerCase();
  const seen = new Set<string>();
  const out: TermSuggestion[] = [];
  for (const x of list) {
    const wrong = x.wrong.trim().slice(0, 60);
    const right = x.right.trim().slice(0, 60);
    const key = wrong.toLowerCase();
    if (!wrong || !right || wrong.includes("=>") || right.includes("=>") || wrong.includes("\n") || right.includes("\n")) continue;
    if (squash(wrong) === squash(right) || !hay.includes(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ wrong, right });
    if (out.length >= max) break;
  }
  return out;
}

/** Thêm dòng "sai => đúng" vào từ điển (bỏ qua nếu đã có hoặc sẽ vượt giới hạn độ dài). */
export function addGlossaryRule(glossary: string, wrong: string, right: string): string {
  const line = `${wrong.replace(/[,\n]/g, " ").trim()} => ${right.replace(/\n/g, " ").trim()}`;
  const lines = glossary.split(/\r?\n/).filter(Boolean);
  if (lines.some((l) => l.toLowerCase() === line.toLowerCase())) return glossary;
  const next = [...lines, line].join("\n");
  return next.length > MAX_GLOSSARY_CHARS ? glossary : next;
}
