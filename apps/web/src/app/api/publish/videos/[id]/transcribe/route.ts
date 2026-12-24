import { NextResponse } from "next/server";
import { z } from "zod";
import { speechLengthViolation, sttViolation } from "@/lib/plan";
import { PLAN_LIMITS } from "@/lib/limits";
import { MAX_PART_BYTES } from "@/lib/publish/transcript";
import { guard, jsonError } from "@/lib/server/publish/http";
import { sttMinutesUsed } from "@/lib/server/publish/quota";
import { loadSttKey, SttError, transcribe } from "@/lib/server/publish/stt";
import { planForWorkspace } from "@/lib/server/plan";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Video 2 giờ là 12 khúc: đủ cho hai video dài nhất mỗi giờ. */
const limiter = createRateLimiter(26, 3_600_000);
const Fields = z.object({ start: z.coerce.number().int().min(0), language: z.enum(["auto", "vi", "en"]).catch("vi") });

/**
 * Nghe MỘT khúc (tối đa 10 phút, MP3) của video dài, trả các từ có mốc giờ tính từ đầu khúc. Trình duyệt ghép các khúc rồi gửi lời thoại cho `analyze`.
 * Âm thanh không được lưu. Khúc đầu ghi `analysis_started_at` để cả video tính vào hạn mức phút của tháng, kể cả khi người dùng bỏ dở.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_PART_BYTES + 16 * 1024) return jsonError("Khúc âm thanh quá lớn.", 413);
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  const f = Fields.safeParse({ start: form?.get("start"), language: form?.get("language") });
  if (!(audio instanceof Blob) || audio.size < 1000 || !f.success) return jsonError("Yêu cầu không hợp lệ", 400);
  if (audio.size > MAX_PART_BYTES) return jsonError("Khúc âm thanh quá lớn.", 413);

  const admin = createAdminClient();
  const { data: video } = await admin.from("social_videos").select("duration_sec").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!video) return jsonError("Không tìm thấy video", 404);
  const duration = Number(video.duration_sec ?? 0);
  if (f.data.start > 0 && f.data.start >= duration) return jsonError("Yêu cầu không hợp lệ", 400);
  const plan = await planForWorkspace(auth.workspaceId);
  const long = speechLengthViolation(plan, f.data.start);
  if (long) return jsonError(long.message, 403, { code: long.code });

  const key = await loadSttKey(admin, auth.user.id);
  if (!key) return jsonError("Chưa có key nhận dạng giọng nói. Vào mục AI và thương hiệu ở trang Cài đặt để gắn key ElevenLabs (hoặc OpenAI).", 409, { needKey: "stt" });
  if (key.shared) {
    const used = await sttMinutesUsed(admin, auth.workspaceId, id);
    const v = used === null ? null : sttViolation(plan, used, Math.min(duration, PLAN_LIMITS[plan].sttVideoSeconds) / 60);
    if (v) return jsonError(v.message, 403, { code: v.code });
  }
  if (f.data.start === 0) await admin.from("social_videos").update({ analysis_status: "running", analysis_error: null, analysis_started_at: new Date().toISOString() }).eq("id", id);
  try {
    const t = await transcribe(key, new Blob([await audio.arrayBuffer()], { type: "audio/mpeg" }), f.data.language);
    return NextResponse.json({ words: t.words, language: t.language, provider: t.provider, model: t.model });
  } catch (e) {
    const message = e instanceof SttError ? e.message : "Không phân tích được video, thử lại sau.";
    await admin.from("social_videos").update({ analysis_status: "failed", analysis_error: message.slice(0, 300) }).eq("id", id);
    return jsonError(message, e instanceof SttError ? e.status : 502);
  }
}
