import { NextResponse } from "next/server";
import { z } from "zod";
import { featureViolation } from "@/lib/plan";
import { Idea, MAX_TOPIC } from "@/lib/publish/ideas";
import { brandFor } from "@/lib/publish/media-settings";
import { CaptionError, loadAiKey } from "@/lib/server/publish/caption-ai";
import { suggestIdeas, writeScript, type ChannelContext } from "@/lib/server/publish/creator-ai";
import { guard, jsonError, readJson, type Authed } from "@/lib/server/publish/http";
import { listChannels } from "@/lib/server/publish/channels";
import { loadMediaSettings } from "@/lib/server/publish/media-settings";
import { planForWorkspace } from "@/lib/server/plan";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const limiter = createRateLimiter(30, 3_600_000);
const lang = z.enum(["vi", "en"]).default("vi");
const Input = z.union([z.object({ idea: Idea, lang }), z.object({ topic: z.string().trim().max(MAX_TOPIC).default(""), lang })]);

const EXCERPT = 300;
const RECENT = 25;
const TOP = 10;

/** Video gần đây + video nhiều lượt xem nhất của workspace, kèm vài câu đầu của lời thoại. */
async function channelContext(auth: Authed): Promise<ChannelContext> {
  const ws = auth.workspaceId;
  const cols = "id, title, segments:transcript->segments";
  const videos = () => auth.supabase.from("social_videos").select(cols).eq("workspace_id", ws).eq("status", "ready").eq("kind", "video");
  const [recent, posts, settings, channels] = await Promise.all([
    videos().order("created_at", { ascending: false }).limit(RECENT),
    auth.supabase.from("social_posts").select("video_id, views:stats->views").eq("workspace_id", ws).eq("status", "published").order("published_at", { ascending: false }).limit(500),
    loadMediaSettings(auth.supabase, ws),
    listChannels(createAdminClient(), ws),
  ]);
  const views = new Map<string, number>();
  for (const p of (posts.data ?? []) as { video_id: string; views: unknown }[]) if (typeof p.views === "number") views.set(p.video_id, (views.get(p.video_id) ?? 0) + p.views);
  type Row = { id: string; title: string | null; segments: { t?: string }[] | null };
  const rows = (recent.data ?? []) as unknown as Row[];
  const have = new Set(rows.map((r) => r.id));
  const top = [...views].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([id]) => id).filter((id) => !have.has(id));
  if (top.length) rows.push(...(((await videos().in("id", top)).data ?? []) as unknown as Row[]));
  return {
    brand: brandFor(settings, channels?.length === 1 ? channels[0]!.id : null),
    videos: rows
      .map((r) => ({ title: (r.title ?? "").slice(0, 150), excerpt: (Array.isArray(r.segments) ? r.segments : []).slice(0, 8).map((g) => g.t ?? "").join(" ").slice(0, EXCERPT), views: views.get(r.id) ?? null }))
      .sort((a, b) => (b.views ?? -1) - (a.views ?? -1)),
  };
}

/** Gói Trả phí. `{topic?}` → 6 ý tưởng video từ thư viện và số liệu của kênh; `{idea}` → kịch bản cho một ý tưởng. Không lưu ở máy chủ. */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const v = featureViolation(await planForWorkspace(auth.workspaceId), "ideas");
  if (v) return jsonError(v.message, 403, { code: v.code });
  const p = Input.safeParse(await readJson(req));
  if (!p.success) return jsonError("Yêu cầu không hợp lệ", 400);
  try {
    const ctx = await channelContext(auth);
    if (!ctx.videos.length && !ctx.brand.about && !("topic" in p.data && p.data.topic)) return jsonError("Thư viện chưa có video. Hãy nhập chủ đề bạn muốn làm, hoặc tải vài video lên trước.", 422);
    const key = await loadAiKey(createAdminClient(), auth.user.id, auth.workspaceId);
    if (!key) return jsonError("Chưa có API key AI. Vào mục AI và thương hiệu ở trang Cài đặt để gắn key.", 409, { needKey: true });
    if ("idea" in p.data) return NextResponse.json({ script: await writeScript(key, ctx, p.data.idea, p.data.lang) });
    return NextResponse.json({ ideas: await suggestIdeas(key, ctx, p.data.topic, p.data.lang) });
  } catch (e) {
    return e instanceof CaptionError ? jsonError(e.message, e.status) : jsonError("AI đang bận, thử lại sau ít phút nhé.", 502);
  }
}
