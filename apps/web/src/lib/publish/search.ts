import { fold } from "./library";
import type { TSegment } from "./transcript";

/** Một chỗ khớp trong nội dung: `at` = giây của câu nói, null = khớp mô tả hình ảnh do AI xem. */
export interface SearchHit {
  at: number | null;
  text: string;
}
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
export const MAX_HITS = 5;

const clean = (s: string, marks: boolean) => (marks ? s.normalize("NFC").toLowerCase() : fold(s)).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Tìm cụm từ trong lời thoại (kể cả cụm nằm vắt qua hai câu) và mô tả hình. Khớp từ ĐẦU một từ nên gõ dở vẫn ra ("giá sh" → "giá ship").
 * Gõ có dấu thì so có dấu ("giá" không ra "gia đình"), gõ không dấu thì bỏ dấu.
 */
export function findInMedia(q: string, segments: TSegment[], visual: string | null): SearchHit[] {
  const marks = fold(q) !== q.normalize("NFC").toLowerCase().trim();
  const needle = clean(q, marks);
  if (needle.length < MIN_QUERY) return [];
  let all = " ";
  const starts = segments.map((g) => {
    const from = all.length;
    const t = clean(g.t, marks);
    if (t) all += `${t} `;
    return from;
  });
  const hits: SearchHit[] = [];
  let last = -1;
  for (let i = all.indexOf(` ${needle}`); i >= 0 && hits.length < MAX_HITS; i = all.indexOf(` ${needle}`, i + 1)) {
    const k = starts.findLastIndex((s) => s <= i + 1);
    if (k !== last) hits.push({ at: segments[k]!.s, text: segments[k]!.t });
    last = k;
  }
  // Mô tả hình dài cả đoạn: chỉ đưa ra câu có cụm từ (cụm vắt hai câu thì đưa phần đầu đoạn).
  if (visual && ` ${clean(visual, marks)}`.includes(` ${needle}`)) {
    const sentence = visual.split(/(?<=[.!?])\s+/).find((x) => ` ${clean(x, marks)}`.includes(` ${needle}`)) ?? visual;
    hits.push({ at: null, text: sentence.slice(0, 200) });
  }
  return hits;
}
