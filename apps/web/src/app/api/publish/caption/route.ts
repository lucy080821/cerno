import { NextResponse } from "next/server";
import { z } from "zod";
import { parseTranscript, plainText } from "@/lib/publish/transcript";
import { NEED_INFO_MESSAGE, hasEnoughInfo } from "@/lib/publish/placeholder";
import { PLATFORMS, PLATFORM_MEDIA, type MediaKind } from "@/lib/publish/types";
import { CaptionError, loadAiKey, writeBrandCaptions } from "@/lib/server/publish/caption-ai";
import { loadMediaSettings } from "@/lib/server/publish/media-settings";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limiter = createRateLimiter(20, 60_000);

const Input = z.object({
  videoId: z.string().uuid(),
  platforms: z.array(z.enum(PLATFORMS)).min(1).max(PLATFORMS.length),
  note: z.string().max(2000).optional(),
  tone: z.string().max(100).optional(),
  /** Tài khoản sẽ đăng của từng nền tảng: để lấy hồ sơ thương hiệu của đúng kênh. */
  connections: z.record(z.enum(PLATFORMS), z.string().uuid()).optional(),
  lang: z.enum(["vi", "en"]).default("vi"),
});

/** AI viết caption riêng cho từng nền tảng bằng API key của người dùng (chưa có key → 409 kèm hướng dẫn). */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const admin = createAdminClient();
  let key;
  try {
    key = await loadAiKey(admin, auth.user.id, auth.workspaceId);
  } catch (e) {
    return jsonError(e instanceof CaptionError ? e.message : "Không kiểm tra được hạn mức AI.", e instanceof CaptionError ? e.status : 500);
  }
  if (!key) return jsonError("Chưa có API key AI. Vào mục AI và thương hiệu ở trang Cài đặt để gắn key Claude, OpenAI hoặc máy chủ AI của bạn.", 409, { needKey: true });
  // Có lời thoại đã nhận dạng (AI đọc video) thì dùng luôn; chưa chạy migration 0037 thì đọc lại không có cột đó.
  const run = (cols: string) => auth.supabase.from("social_videos").select(cols).eq("id", parsed.data.videoId).eq("workspace_id", auth.workspaceId).maybeSingle();
  let res = await run("title, note, transcript");
  if (res.error?.code === "42703") res = await run("title, note");
  const video = res.data as unknown as { title?: string; note?: string; transcript?: unknown } | null;
  if (!video) return jsonError("Không tìm thấy video", 404);
  const vis = await run("visual_summary");
  const kindRes = await run("kind");
  const media: MediaKind = ((kindRes.data as unknown as { kind?: MediaKind } | null)?.kind) === "image" ? "image" : "video";
  const visual = vis.error ? undefined : ((vis.data as unknown as { visual_summary?: string | null } | null)?.visual_summary ?? undefined);
  const tr = parseTranscript(video.transcript);
  const info = {
    title: (video.title as string) ?? "",
    note: parsed.data.note ?? ((video.note as string) || ""),
    transcript: tr ? plainText(tr) : undefined,
    visual,
  };
  // Cần lời thoại, mô tả hình ảnh (AI đã xem video) hoặc mô tả của người dùng. Thiếu cả ba thì báo ngay thay vì để AI điền khuôn mẫu.
  if (!hasEnoughInfo(info)) return jsonError(NEED_INFO_MESSAGE, 422, { needInfo: true });
  try {
    const platforms = parsed.data.platforms.filter((p) => PLATFORM_MEDIA[p].includes(media));
    if (!platforms.length) return jsonError("Các nền tảng đã chọn không nhận loại nội dung này.", 400);
    const wanted = parsed.data.connections ?? {};
    const ids = platforms.map((p) => wanted[p]).filter((x): x is string => !!x);
    // Qua RLS + lọc workspace: mã tài khoản lạ thì chỉ dùng hồ sơ chung.
    const conns = ids.length ? ((await auth.supabase.from("oauth_connections").select("id, channel_id").eq("workspace_id", auth.workspaceId).in("id", ids)).data ?? []) : [];
    const channelById = new Map(conns.map((c) => [c.id as string, c.channel_id as string | null]));
    const channelOf = Object.fromEntries(platforms.map((p) => [p, channelById.get(wanted[p] ?? "") ?? null]));
    const settings = await loadMediaSettings(auth.supabase, auth.workspaceId);
    const captions = await writeBrandCaptions(key, { platforms, ...info, media, lang: parsed.data.lang, tone: parsed.data.tone ?? "" }, settings, channelOf, tr?.language);
    return NextResponse.json({ captions });
  } catch (e) {
    if (e instanceof CaptionError) return jsonError(e.message, e.status, e.code ? { needInfo: true } : undefined);
    return jsonError("AI không viết được caption, thử lại nhé.", 502);
  }
}
