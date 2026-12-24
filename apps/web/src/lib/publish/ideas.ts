import { z } from "zod";

/** Ý tưởng video do AI gợi ý từ thư viện và số liệu của kênh. */
export const IDEA_COUNT = 6;
export const MAX_TOPIC = 200;

const text = (max: number) => z.preprocess((v) => String(v ?? "").trim().slice(0, max), z.string());
export const Idea = z.object({
  title: text(120).refine((t) => t !== ""),
  hook: text(300),
  why: text(400),
  format: z.enum(["short", "long"]).catch("short"),
  outline: z.preprocess((v) => (Array.isArray(v) ? v : []).map((x) => String(x ?? "").trim().slice(0, 200)).filter(Boolean).slice(0, 6), z.array(z.string())),
});
export type Idea = z.infer<typeof Idea>;

/** Giữ các ý tưởng đọc được, bỏ ý hỏng. */
export function cleanIdeas(raw: unknown): Idea[] {
  const list = (raw as { ideas?: unknown } | null)?.ideas;
  if (!Array.isArray(list)) return [];
  return list.flatMap((x) => {
    const r = Idea.safeParse(x);
    return r.success ? [r.data] : [];
  }).slice(0, IDEA_COUNT);
}

/** Ý tưởng + kịch bản thành chữ thuần để sao chép. */
export const ideaText = (i: Idea, script?: string): string => [i.title, i.hook, script ?? i.outline.map((o) => `- ${o}`).join("\n")].filter(Boolean).join("\n\n");
