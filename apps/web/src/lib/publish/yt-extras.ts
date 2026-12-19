import { z } from "zod";

/**
 * "Dẫn người xem từ Short sang video dài" trên YouTube. API YouTube KHÔNG cho đặt video liên quan, thẻ (cards), end screen hay ghim
 * bình luận, nên Cerno chỉ làm phần API cho phép (link cuối mô tả + bình luận) và lưu KẾ HOẠCH cho phần phải bấm ở YouTube Studio.
 * Phần thuần dùng chung hai phía, không import gì của máy chủ.
 */

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** YouTube: tổng độ dài các tag tối đa 500 ký tự (tag có khoảng trắng tính thêm 2 dấu nháy, mỗi tag 1 dấu phẩy). */
export const YT_TAGS_MAX = 500;
const tagText = (r: string) => r.replace(/[<>,#]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
const tagCost = (t: string) => t.length + (t.includes(" ") ? 2 : 0) + 1;

/** Tags hợp lệ với YouTube: bỏ `< > , #`, mỗi tag ≤ 100 ký tự, bỏ trùng, tổng ≤ 480 (chừa lề cho cách đếm của YouTube); vượt thì bỏ tag thừa. */
export function cleanTags(raw: string[]): string[] {
  const out: string[] = [];
  let total = 0;
  for (const r of raw) {
    const t = tagText(r);
    if (!t || out.includes(t) || total + tagCost(t) > YT_TAGS_MAX - 20) continue;
    out.push(t);
    total += tagCost(t);
  }
  return out;
}

/** Độ dài các tag (không bỏ tag nào) để hiện "x/500" và báo đỏ khi vượt. */
export const ytTagsUsed = (raw: string[]): number => [...new Set(raw.map(tagText).filter(Boolean))].reduce((n, t) => n + tagCost(t), 0);

/** Mã video từ link YouTube (watch, youtu.be, shorts, live, embed) hoặc chính mã 11 ký tự; không nhận ra thì null. */
export function youtubeIdOf(input: string): string | null {
  const s = input.trim();
  if (YT_ID.test(s)) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com") id = u.searchParams.get("v") ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname)?.[1] ?? null;
  return id && YT_ID.test(id) ? id : null;
}

/** Short trỏ tới video dài: link thêm vào cuối mô tả và (tuỳ chọn) đăng thành bình luận trên Short. */
export const NextVideo = z.object({
  videoId: z.string().regex(YT_ID),
  /** Câu dẫn đứng trước link. */
  lead: z.string().trim().max(120).optional(),
  comment: z.boolean().default(true),
});
export type NextVideo = z.infer<typeof NextVideo>;

export const DEFAULT_LEAD = "Xem đầy đủ:";
export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const nextLine = (n: NextVideo) => `${n.lead?.trim() || DEFAULT_LEAD} ${watchUrl(n.videoId)}`;

/** Mô tả kèm dòng dẫn ở cuối; cắt phần mô tả (không cắt link) để tổng không vượt `max`. */
export function withNextLink(description: string, next: NextVideo | undefined, max = 5000): string {
  if (!next) return description.slice(0, max);
  const tail = `\n\n${nextLine(next)}`;
  return description.slice(0, Math.max(0, max - tail.length)).trimEnd() + tail;
}
export const nextCommentText = (n: NextVideo) => nextLine(n).slice(0, 10_000);

/** Thẻ (card) dự định hiện ở giây `atSec` của video dài; `target` = link/mã video hoặc playlist, chỉ để người dùng nhập ở Studio. */
export const CardPlan = z.object({
  atSec: z.number().int().min(0).max(43_200),
  target: z.string().trim().min(1).max(200),
  label: z.string().trim().max(30).default(""),
});
export type CardPlan = z.infer<typeof CardPlan>;
export const MAX_CARDS = 5;

/** End screen: YouTube chỉ cho bật khi video ≥ 25 giây, phần tử hiện 5–20 giây cuối. */
export const END_SCREEN_MIN_VIDEO_SEC = 25;
export const END_TEMPLATES = {
  video_subscribe: "1 video + nút Đăng ký",
  two_videos: "2 video",
  playlist: "1 playlist + nút Đăng ký",
} as const;
export type EndTemplate = keyof typeof END_TEMPLATES;
export const EndScreenPlan = z.object({
  template: z.enum(Object.keys(END_TEMPLATES) as [EndTemplate, ...EndTemplate[]]),
  seconds: z.number().int().min(5).max(20).default(10),
  /** Video/playlist đích (link hoặc mã), tối đa 2. */
  targets: z.array(z.string().trim().min(1).max(200)).max(2).default([]),
});
export type EndScreenPlan = z.infer<typeof EndScreenPlan>;

/** Việc đã làm xong ở YouTube Studio (người dùng tự tick). */
export const STUDIO_KEYS = ["related", "pin", "cards", "endScreen"] as const;
export type StudioKey = (typeof STUDIO_KEYS)[number];
export const StudioDone = z.object({ related: z.boolean(), pin: z.boolean(), cards: z.boolean(), endScreen: z.boolean() }).partial();
export type StudioDone = z.infer<typeof StudioDone>;

export interface StudioTask {
  key: StudioKey;
  title: string;
  detail: string;
  done: boolean;
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/** "1:05" / "65" / "1:02:03" → giây; sai định dạng thì null. */
export function parseClock(s: string): number | null {
  const m = /^(?:(\d+):)?(?:(\d+):)?(\d+)$/.exec(s.trim());
  if (!m) return null;
  const parts = s.trim().split(":").map(Number);
  return parts.reduce((a, n) => a * 60 + n, 0);
}

/** Việc phải làm trong YouTube Studio của một bài YouTube, theo kế hoạch đã lưu ở `options`. Không có kế hoạch thì không có việc. */
export function studioTasks(format: "short" | "long", options: Record<string, unknown> | null | undefined): StudioTask[] {
  const o = options ?? {};
  const done = StudioDone.safeParse(o.studio);
  const d = done.success ? done.data : {};
  const out: StudioTask[] = [];
  if (format === "short") {
    const next = NextVideo.safeParse(o.next);
    if (!next.success) return out;
    out.push({ key: "related", title: "Gắn video liên quan", detail: `Studio → Chi tiết → Video liên quan → chọn ${watchUrl(next.data.videoId)}`, done: !!d.related });
    if (next.data.comment) out.push({ key: "pin", title: "Ghim bình luận có link", detail: "Mở bình luận Cerno đã đăng trên Short → ⋮ → Ghim", done: !!d.pin });
    return out;
  }
  const cards = z.array(CardPlan).safeParse(o.cards);
  if (cards.success && cards.data.length)
    out.push({
      key: "cards",
      title: `Thêm ${cards.data.length} thẻ`,
      detail: `Studio → Trình chỉnh sửa → Thẻ: ${[...cards.data].sort((a, b) => a.atSec - b.atSec).map((c) => `${mmss(c.atSec)} → ${c.target}${c.label ? ` ("${c.label}")` : ""}`).join("; ")}`,
      done: !!d.cards,
    });
  const end = EndScreenPlan.safeParse(o.endScreen);
  if (end.success)
    out.push({
      key: "endScreen",
      title: "Thêm end screen",
      detail: `Studio → Trình chỉnh sửa → Màn hình kết thúc: ${END_TEMPLATES[end.data.template]}, ${end.data.seconds} giây cuối${end.data.targets.length ? `, đích: ${end.data.targets.join(", ")}` : ""}. Mẹo: dùng "Nhập từ video" để lấy end screen của video đã làm.`,
      done: !!d.endScreen,
    });
  return out;
}
