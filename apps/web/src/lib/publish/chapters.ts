/** Mục lục (chapters) của video dài trên YouTube: YouTube tự nhận khi mô tả có các dòng "giờ + tên", mốc đầu 0:00, từ 3 mốc, mỗi mục từ 10 giây. */
export interface Chapter {
  at: number;
  title: string;
}

export const MIN_CHAPTERS = 3;
export const MAX_CHAPTERS = 20;
export const MIN_CHAPTER_SEC = 10;
export const MAX_CHAPTER_TITLE = 60;
/** Video ngắn hơn mức này không cần mục lục. */
export const MIN_CHAPTER_VIDEO_SEC = 60;

/** Sửa đầu ra của AI cho đúng luật YouTube; không đủ mốc thì []. */
export function cleanChapters(raw: unknown, duration: number): Chapter[] {
  const list = (raw as { chapters?: unknown } | null)?.chapters;
  if (!Array.isArray(list)) return [];
  const all = list
    .map((c) => ({ at: Math.floor(Number((c as Chapter)?.at)), title: String((c as Chapter)?.title ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_CHAPTER_TITLE) }))
    .filter((c) => Number.isFinite(c.at) && c.at >= 0 && c.at <= duration - MIN_CHAPTER_SEC && c.title)
    .sort((a, b) => a.at - b.at);
  const out: Chapter[] = [];
  for (const c of all) {
    if (!out.length) out.push({ ...c, at: 0 });
    else if (c.at - out[out.length - 1]!.at >= MIN_CHAPTER_SEC) out.push(c);
  }
  return out.length >= MIN_CHAPTERS ? out.slice(0, MAX_CHAPTERS) : [];
}

/** 0:00, 12:05, 1:02:03 (dạng YouTube nhận). */
export const chapterTime = (sec: number): string => {
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(sec / 3600);
  const m = Math.floor(sec / 60) % 60;
  return h ? `${h}:${two(m)}:${two(sec % 60)}` : `${m}:${two(sec % 60)}`;
};

const LINE = /^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s+\S/;

/** Đặt mục lục vào mô tả: thay khối mục lục cũ (từ 3 dòng mốc giờ liền nhau) nếu có, không thì thêm vào cuối, trước dòng hashtag cuối. */
export function withChapters(description: string, chapters: Chapter[]): string {
  const block = chapters.map((c) => `${chapterTime(c.at)} ${c.title}`);
  const lines = description.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    let j = i;
    while (j < lines.length && LINE.test(lines[j]!)) j++;
    if (j - i >= MIN_CHAPTERS) return [...lines.slice(0, i), ...block, ...lines.slice(j)].join("\n");
    if (j > i) i = j;
  }
  const text = description.trimEnd();
  const tags = /(?:^|\n)[ \t]*(#[^\s#]+(?:[ \t]+#[^\s#]+)*)$/.exec(text);
  const body = (tags ? text.slice(0, tags.index) : text).trimEnd();
  return [body, block.join("\n"), tags?.[1]].filter(Boolean).join("\n\n");
}
