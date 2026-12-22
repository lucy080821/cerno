import { NextResponse } from "next/server";
import { z } from "zod";
import { isJpeg, MAX_FRAME_BYTES, MAX_FRAMES } from "@/lib/publish/frames";
import { sttViolation } from "@/lib/plan";
import { sttMinutesUsed } from "@/lib/server/publish/quota";
import { planForWorkspace } from "@/lib/server/plan";
import { applyGlossary, clipForPrompt, hasSpeech, MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, plainText, type TermSuggestion, type Transcript } from "@/lib/publish/transcript";
import { platformsFor, type MediaKind } from "@/lib/publish/types";
import { CaptionError, loadAiKey, writeCaptions } from "@/lib/server/publish/caption-ai";
import { guard, jsonError, missingTable } from "@/lib/server/publish/http";
import { loadSttKey, SttError, transcribe, type SttLanguage } from "@/lib/server/publish/stt";
import { suggestTerms } from "@/lib/server/publish/term-ai";
import { describeFrames, supportsVision } from "@/lib/server/publish/vision";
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
 * AI đọc video: trình duyệt tách ÂM THANH (WAV 16 kHz mono) và vài KHUNG HÌNH (JPEG nhỏ) rồi gửi lên đây. Máy chủ chuyển âm thanh cho dịch vụ
 * nhận dạng giọng nói bằng key của người dùng (ElevenLabs Scribe hoặc OpenAI whisper-1) → lời thoại; chuyển khung hình cho AI xem hình (key viết
 * caption của họ, nếu model xem được ảnh) → đoạn mô tả hình ảnh; rồi soạn sẵn caption/mô tả/hook cho cả 3 nền tảng. Âm thanh và khung hình
 * KHÔNG được lưu (chỉ lưu lời thoại + đoạn mô tả bằng chữ). Có thể chỉ có âm thanh, chỉ có khung hình, hoặc cả hai.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_AUDIO_BYTES + MAX_FRAMES * MAX_FRAME_BYTES + 64 * 1024) return jsonError("Dữ liệu gửi lên quá lớn (âm thanh tối đa 25 MB, khoảng 10 phút).", 413);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("Yêu cầu không hợp lệ", 400);
  }
  const rawAudio = form.get("audio");
  const audio = rawAudio instanceof Blob && rawAudio.size >= 1000 ? rawAudio : null;
  if (audio && audio.size > MAX_AUDIO_BYTES) return jsonError("Âm thanh quá lớn (tối đa 25 MB, khoảng 10 phút).", 413);
  // Khung hình: kiểm số lượng, dung lượng và chữ ký JPEG (không tin loại MIME do trình duyệt gửi); khung hỏng thì bỏ.
  const frames: string[] = [];
  for (const f of form.getAll("frame").slice(0, MAX_FRAMES)) {
    if (!(f instanceof Blob) || f.size < 200 || f.size > MAX_FRAME_BYTES) continue;
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (isJpeg(bytes)) frames.push(Buffer.from(bytes).toString("base64"));
  }
  if (!audio && !frames.length) return jsonError("Không có âm thanh hay hình ảnh để phân tích.", 400);
  const lp = Lang.safeParse(form.get("language") ?? "vi");
  const language: SttLanguage = lp.success ? lp.data : "vi";

  const admin = createAdminClient();
  const { data: video, error } = await admin
    .from("social_videos")
    .select("id, title, note, analysis_status, analysis_started_at, duration_sec")
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .maybeSingle();
  if (error) return missingTable(error) ? jsonError("Cần chạy migration 0037_video_ai.sql trên Supabase.", 409, { migrationNeeded: true }) : jsonError("Không đọc được video", 500);
  if (!video) return jsonError("Không tìm thấy video", 404);
  // Ảnh (migration 0040): chỉ có một "khung hình" là chính ảnh; thiếu cột kind = video.
  const kindRow = await admin.from("social_videos").select("kind").eq("id", id).maybeSingle();
  const media: MediaKind = (kindRow.data as { kind?: string } | null)?.kind === "image" ? "image" : "video";
  const started = video.analysis_started_at ? Date.parse(video.analysis_started_at as string) : 0;
  if (video.analysis_status === "running" && Date.now() - started < STALE_RUN_MS) return jsonError("Video này đang được phân tích, đợi một chút nhé.", 409);

  const sttKey = audio ? await loadSttKey(admin, auth.user.id) : null;
  // Key nhận dạng dùng chung của Cerno thì tính vào hạn mức phút của gói (key riêng của người dùng thì không).
  if (sttKey?.shared) {
    const used = await sttMinutesUsed(admin, auth.workspaceId, id);
    const v = used === null ? null : sttViolation(await planForWorkspace(auth.workspaceId), used, Math.min(Number(video.duration_sec ?? 0), MAX_AUDIO_SECONDS) / 60);
    if (v) return jsonError(v.message, 403, { code: v.code });
  }
  let llm;
  try {
    llm = await loadAiKey(admin, auth.user.id, auth.workspaceId);
  } catch (e) {
    return jsonError(e instanceof CaptionError ? e.message : "Không kiểm tra được hạn mức AI.", e instanceof CaptionError ? e.status : 500);
  }
  const canSee = frames.length > 0 && !!llm && supportsVision(llm);
  // Không có gì để dùng: có âm thanh mà thiếu key nhận dạng giọng nói, và cũng không xem hình được.
  if (!canSee && !sttKey) {
    return audio
      ? jsonError("Chưa có key nhận dạng giọng nói. Vào thẻ Cài đặt AI để gắn key ElevenLabs (hoặc OpenAI).", 409, { needKey: "stt" })
      : jsonError("Chưa có API key AI xem được hình ảnh. Vào thẻ Cài đặt AI để gắn key Claude hoặc OpenAI.", 409, { needKey: "llm" });
  }

  // Cột visual_summary (0039) và term_suggestions (0050): chưa chạy migration thì ghi lại không có cột đó (vẫn lưu lời thoại và bản nháp).
  const patch = async (v: Record<string, unknown>) => {
    const r = await admin.from("social_videos").update(v).eq("id", id);
    if (r.error?.code === "42703") {
      const { visual_summary: _a, term_suggestions: _b, ...rest } = v;
      void _a;
      void _b;
      await admin.from("social_videos").update(rest).eq("id", id);
    }
  };
  await patch({ analysis_status: "running", analysis_error: null, analysis_started_at: new Date().toISOString() });

  const notes: string[] = [];
  try {
    // 1) Lời thoại (nếu có âm thanh + key). Lỗi nhận dạng chỉ làm hỏng cả lần phân tích khi không có hình để dùng thay.
    let transcript: Transcript | null = null;
    let speech = false;
    if (audio && sttKey) {
      try {
        transcript = await transcribe(sttKey, audio, language);
        // Sửa thuật ngữ theo từ điển của người dùng (thiếu cột/bảng thì bỏ qua).
        const { data: gp } = await admin.from("social_ai_prefs").select("glossary").eq("user_id", auth.user.id).maybeSingle();
        if (gp?.glossary) transcript = applyGlossary(transcript, gp.glossary as string);
        speech = hasSpeech(plainText(transcript));
      } catch (e) {
        if (!canSee) throw e;
        notes.push(e instanceof SttError ? e.message : "Chưa nhận dạng được lời thoại.");
      }
    } else if (audio) notes.push("Chưa có key nhận dạng giọng nói nên AI chỉ xem hình.");

    // 2) Hình ảnh (nếu có khung hình và model xem được ảnh).
    let visual: string | null = null;
    if (canSee && llm) {
      try {
        visual = await describeFrames(llm, frames, { title: (video.title as string) ?? "", note: (video.note as string) ?? "" });
      } catch (e) {
        notes.push(e instanceof CaptionError ? e.message : "AI chưa xem được hình ảnh.");
      }
    } else if (frames.length && llm) notes.push("Model AI bạn gắn chưa xem được hình ảnh nên AI chỉ nghe lời thoại.");

    if (!speech && !visual) {
      // Không nghe được gì và không xem được gì.
      await patch({ analysis_status: "no_speech", transcript, ai_draft: null, visual_summary: null, term_suggestions: null, analysis_error: notes[0]?.slice(0, 300) ?? null, analyzed_at: new Date().toISOString() });
      return NextResponse.json({ status: "no_speech", note: notes[0] ?? null });
    }

    // 3) Soạn sẵn caption/mô tả/hook cho cả 3 nền tảng từ lời thoại + mô tả hình ảnh.
    let draft: { at: string; lang: "vi" | "en"; captions: unknown } | null = null;
    if (!llm) notes.push("Chưa có API key AI viết caption nên chỉ có lời thoại.");
    else {
      const lang: "vi" | "en" = transcript?.language === "en" ? "en" : "vi";
      try {
        const captions = await writeCaptions(llm, {
          platforms: platformsFor(media),
          media,
          title: (video.title as string) ?? "",
          note: (video.note as string) ?? "",
          lang,
          tone: "",
          transcript: speech && transcript ? plainText(transcript) : undefined,
          visual: visual ?? undefined,
        });
        draft = { at: new Date().toISOString(), lang, captions };
      } catch (e) {
        notes.push(e instanceof CaptionError ? e.message : "AI chưa viết được caption.");
      }
    }
    // 4) AI rà lời thoại tìm thuật ngữ nghe sai, chờ người dùng duyệt (phần thêm: lỗi thì bỏ qua).
    let terms: TermSuggestion[] = [];
    if (llm && speech && transcript) {
      try {
        terms = await suggestTerms(llm, clipForPrompt(plainText(transcript)));
      } catch {
        /* không có gợi ý cũng không sao */
      }
    }
    const draftError = notes.length ? notes.join(" ").slice(0, 300) : null;
    await patch({ analysis_status: "done", transcript, ai_draft: draft, visual_summary: visual, term_suggestions: terms, analysis_error: draftError, analyzed_at: new Date().toISOString() });
    return NextResponse.json({ status: "done", language: transcript?.language, draft: draft?.captions ?? null, draftError, seen: !!visual, heard: speech, terms });
  } catch (e) {
    const message = e instanceof SttError ? e.message : "Không phân tích được video, thử lại sau.";
    await patch({ analysis_status: "failed", analysis_error: message.slice(0, 300) });
    return jsonError(message, e instanceof SttError ? e.status : 502);
  }
}
