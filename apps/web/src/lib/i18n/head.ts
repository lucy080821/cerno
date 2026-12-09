import { site } from "@/lib/site";
import type { Lang } from "./store";

/**
 * Tiêu đề tab và mô tả mặc định theo ngôn ngữ. Chỉ đổi khi tiêu đề hiện tại CHÍNH LÀ tiêu đề mặc định của một trong hai thứ tiếng
 * (trang riêng như editor tự đặt tên dashboard thì không bị đụng tới).
 */
export function titleFor(lang: Lang, current: string): string | null {
  const known = Object.values(site.titles);
  return known.includes(current) && current !== site.titles[lang] ? site.titles[lang] : null;
}

export function descriptionFor(lang: Lang, current: string): string | null {
  const known = Object.values(site.descriptions);
  return known.includes(current) && current !== site.descriptions[lang] ? site.descriptions[lang] : null;
}

/** Áp lên trang hiện tại: `<title>` và `<meta name="description">`. */
export function applyHead(lang: Lang, doc: Document = document): void {
  const t = titleFor(lang, doc.title);
  if (t) doc.title = t;
  const m = doc.querySelector<HTMLMetaElement>('meta[name="description"]');
  const d = m ? descriptionFor(lang, m.content) : null;
  if (m && d) m.content = d;
}
