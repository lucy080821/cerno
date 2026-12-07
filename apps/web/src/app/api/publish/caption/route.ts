import { NextResponse } from "next/server";
import { z } from "zod";
import { PLATFORMS } from "@/lib/publish/types";
import { CaptionError, loadUserKey, writeCaptions } from "@/lib/server/publish/caption-ai";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limiter = createRateLimiter(20, 60_000);

const Input = z.object({
  videoId: z.string().uuid(),
  platforms: z.array(z.enum(PLATFORMS)).min(1).max(3),
  note: z.string().max(2000).optional(),
  tone: z.string().max(100).optional(),
  lang: z.enum(["vi", "en"]).default("vi"),
});

/** AI viết caption riêng cho từng nền tảng bằng API key của người dùng (chưa có key → 409 kèm hướng dẫn). */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const admin = createAdminClient();
  const key = await loadUserKey(admin, auth.user.id);
  if (!key) return jsonError("Chưa có API key AI. Vào thẻ Cài đặt AI để gắn key Claude, OpenAI hoặc máy chủ AI của bạn.", 409, { needKey: true });
  const { data: video } = await auth.supabase.from("social_videos").select("title, note").eq("id", parsed.data.videoId).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!video) return jsonError("Không tìm thấy video", 404);
  try {
    const captions = await writeCaptions(key, {
      platforms: parsed.data.platforms,
      title: (video.title as string) ?? "",
      note: parsed.data.note ?? ((video.note as string) || ""),
      lang: parsed.data.lang,
      tone: parsed.data.tone ?? "",
    });
    return NextResponse.json({ captions });
  } catch (e) {
    if (e instanceof CaptionError) return jsonError(e.message, e.status);
    return jsonError("AI không viết được caption, thử lại nhé.", 502);
  }
}
