import { bareWord } from "./subtitles";
import type { TWord } from "./transcript";
import { clipStarts, type Clip } from "./video-edit";

/**
 * Sửa video bằng lời thoại: từ được chọn trong lời thoại → khoảng thời gian của file nguồn cần bỏ (đưa cho `removeRanges`).
 * Phần thuần, có test (text-edit.test.ts). Mốc thời gian tính bằng giây của file nguồn.
 */

/** Chừa trước từ kế tiếp để âm đầu không bị cụt. */
const LEAD = 0.06;
/** Bỏ một từ thì bỏ luôn quãng nghỉ sau nó, nhưng không quá mức này: quãng dài thường là cảnh không lời. */
const MAX_TAIL = 1;

/** Từ `i` còn nằm trong dải không (xét điểm giữa của từ). */
export function keptWords(clips: Clip[], srcId: string, words: TWord[]): boolean[] {
  const own = clips.filter((c) => c.src === srcId);
  return words.map((w) => {
    const mid = (w.s + w.e) / 2;
    return own.some((c) => mid >= c.in && mid < c.out);
  });
}

/** Các khoảng cần bỏ cho những từ được chọn; các từ liền nhau gộp thành một khoảng. */
export function cutRanges(words: TWord[], picked: ReadonlySet<number>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < words.length; i++) {
    if (!picked.has(i)) continue;
    let j = i;
    while (picked.has(j + 1) && j + 1 < words.length) j++;
    const prev = words[i - 1];
    const next = words[j + 1];
    const start = Math.max(prev?.e ?? 0, words[i]!.s - LEAD);
    const end = next ? Math.min(next.s, Math.max(words[j]!.e, Math.min(next.s - LEAD, words[j]!.e + MAX_TAIL))) : words[j]!.e;
    if (end > start) out.push([start, end]);
    i = j;
  }
  return out;
}

/** Giây `sec` của file nguồn nằm ở đâu trên dải đã ghép; đã bị cắt thì null. */
export function timelineOf(clips: Clip[], srcId: string, sec: number): number | null {
  const i = clips.findIndex((c) => c.src === srcId && sec >= c.in && sec < c.out);
  return i < 0 ? null : clipStarts(clips)[i]! + sec - clips[i]!.in;
}

/** Luôn là từ đệm. */
const FILLERS = new Set(["ờ", "ờm", "ừm", "ưm", "ậm", "uh", "uhm", "um", "umm", "erm", "hmm", "hừm"]);
/** Chỉ là từ đệm khi đứng tách ra ("à, ..."); trong câu thì có nghĩa ("vậy à?", "ừ đúng rồi"). */
const MAYBE = new Set(["à", "ừ", "ơ", "ah", "er"]);
const PAUSE = 0.25;
const RESTART_PAUSE = 0.35;
const MAX_REPEAT = 8;

/**
 * Gợi ý các từ nên bỏ: từ đệm và chỗ nói lặp (nói lại cả cụm, hoặc bỏ dở câu rồi nói lại từ đầu; giữ lần nói SAU). Chỉ là gợi ý, người dùng duyệt
 * trước khi cắt: "luôn luôn", "mình thích ăn phở, mình thích ăn bún" nói liền mạch thì không đụng tới.
 */
export function suggestCuts(words: TWord[]): number[] {
  const w = words.map((x) => bareWord(x.t));
  const gap = (i: number) => (i <= 0 || i >= words.length ? Infinity : words[i]!.s - words[i - 1]!.e);
  const out = new Set<number>();
  const same = (a: number, b: number, n: number) => {
    if (b + n > w.length) return false;
    for (let k = 0; k < n; k++) if (!w[a + k] || w[a + k] !== w[b + k]) return false;
    return true;
  };
  for (let i = 0; i < w.length; i++) {
    if (FILLERS.has(w[i]!)) out.add(i);
    else if (MAYBE.has(w[i]!) && !/[?!]$/.test(words[i]!.t) && gap(i) >= PAUSE && gap(i + 1) >= PAUSE) out.add(i);
  }
  for (let i = 0; i < w.length; i++) {
    for (let n = MAX_REPEAT; n >= 1; n--) {
      // Cụm ngắn dễ là từ láy hoặc nhấn mạnh nên đòi có quãng nghỉ trước lần nói lại; cụm bỏ dở (chỉ trùng 3 từ đầu) đòi quãng nghỉ dài hơn.
      const whole = same(i, i + n, n) && gap(i + n) >= (n >= 4 ? 0 : PAUSE);
      const restart = n >= 3 && same(i, i + n, 3) && gap(i + n) >= RESTART_PAUSE;
      if (!whole && !restart) continue;
      for (let k = i; k < i + n; k++) out.add(k);
      i += n - 1;
      break;
    }
  }
  return [...out].sort((a, b) => a - b);
}
