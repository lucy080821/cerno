import { NextResponse } from "next/server";
import { z } from "zod";
import { hasSpeech, MAX_AUDIO_BYTES, plainText } from "@/lib/publish/transcript";
import { PLATFORMS } from "@/lib/publish/types";
import { CaptionError, loadUserKey, writeCaptions } from "@/lib/server/publish/caption-ai";
import { guard, jsonError, missingTable } from "@/lib/server/publish/http";
import { loadSttKey, SttError, transcribe, type SttLanguage } from "@/lib/server/publish/stt";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Mỗi người tối đa 20 lượt phân tích/giờ: chặn vòng lặp lỗi đốt key của họ. */
const limiter = createRateLimiter(20, 3_600_000);
const STALE_RUN_MS = 5 * 60_000;
const Lang = z.enum(["auto", "vi", "en"]);

/**
 * AI đọc video: trình duyệt tách ÂM THANH (WAV 16 kHz mono) và gửi lên đây, máy chủ chuyển cho dịch vụ nhận dạng giọng nói bằng key của
 * người dùng (ElevenLabs Scribe hoặc OpenAI whisper-1), lưu lời thoại, rồi nhờ AI (key viết caption của họ) soạn sẵn caption/mô tả/hook cho
 * cả 3 nền tảng. Âm thanh KHÔNG được lưu. Thiếu key AI viết caption thì vẫn có lời thoại (và phụ đề sau này).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_AUDIO_BYTES + 64 * 1024) return jsonError("Âm thanh quá lớn (tối đa 25 MB, khoảng 10 phút).", 413);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("Yêu cầu không hợp lệ", 400);
  }
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size < 1000) return jsonError("Không có âm thanh để nhận dạng.", 400);
  if (audio.size > MAX_AUDIO_BYTES) return jsonError("Âm thanh quá lớn (tối đa 25 MB, khoảng 10 phút).", 413);
  const lp = Lang.safeParse(form.get("language") ?? "auto");
  const language: SttLanguage = lp.success ? lp.data : "auto";

  const admin = createAdminClient();
  const { data: video, error } = await admin
    .from("social_videos")
    .select("id, title, note, analysis_status, analysis_started_at")
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .maybeSingle();
  if (error) return missingTable(error) ? jsonError("Cần chạy migration 0037_video_ai.sql trên Supabase.", 409, { migrationNeeded: true }) : jsonError("Không đọc được video", 500);
  if (!video) return jsonError("Không tìm thấy video", 404);
  const started = video.analysis_started_at ? Date.parse(video.analysis_started_at as string) : 0;
  if (video.analysis_status === "running" && Date.now() - started < STALE_RUN_MS) return jsonError("Video này đang được phân tích, đợi một chút nhé.", 409);

  const sttKey = await loadSttKey(admin, auth.user.id);
  if (!sttKey) return jsonError("Chưa có key nhận dạng giọng nói. Vào thẻ Cài đặt AI để gắn key ElevenLabs (hoặc OpenAI).", 409, { needKey: "stt" });

  const patch = (v: Record<string, unknown>) => admin.from("social_videos").update(v).eq("id", id);
  await patch({ analysis_status: "running", analysis_error: null, analysis_started_at: new Date().toISOString() });

  try {
    const transcript = await transcribe(sttKey, audio, language);
    if (!hasSpeech(plainText(transcript))) {
      await patch({ analysis_status: "no_speech", transcript, ai_draft: null, analysis_error: null, analyzed_at: new Date().toISOString() });
      return NextResponse.json({ status: "no_speech" });
    }
    let draft: { at: string; lang: "vi" | "en"; captions: unknown } | null = null;
    let draftError: string | null = null;
    const llm = await loadUserKey(admin, auth.user.id);
    if (!llm) draftError = "Chưa có API key AI viết caption nên chỉ có lời thoại.";
    else {
      const lang: "vi" | "en" = transcript.language === "en" ? "en" : "vi";
      try {
        const captions = await writeCaptions(llm, {
          platforms: [...PLATFORMS],
          title: (video.title as string) ?? "",
          note: (video.note as string) ?? "",
          lang,
          tone: "",
          transcript: plainText(transcript),
        });
        draft = { at: new Date().toISOString(), lang, captions };
      } catch (e) {
        draftError = e instanceof CaptionError ? e.message : "AI chưa viết được caption.";
      }
    }
    await patch({ analysis_status: "done", transcript, ai_draft: draft, analysis_error: draftError, analyzed_at: new Date().toISOString() });
    return NextResponse.json({ status: "done", language: transcript.language, draft: draft?.captions ?? null, draftError });
  } catch (e) {
    const message = e instanceof SttError ? e.message : "Không phân tích được video, thử lại sau.";
    await patch({ analysis_status: "failed", analysis_error: message.slice(0, 300) });
    return jsonError(message, e instanceof SttError ? e.status : 502);
  }
}
