import { api, ApiError, type AiPrefs, type AnalyzeResult } from "@/components/publish/api";
import { PLAN_LIMITS } from "@/lib/limits";
import { extractAudio, NoAudioError } from "./audio-extract";
import { eachAudioPart } from "./audio-parts";
import { extractFrames } from "./frame-extract";
import { audioParts, joinParts, MAX_AUDIO_SECONDS, type AudioPart, type HeardSpeech, type TWord } from "./transcript";
import { videoMeta } from "./video-render";

/** Số khúc gửi đi nghe cùng lúc. */
const SENDING = 3;

/** Nghe video dài (gói Trả phí): tách từng khúc 10 phút, gửi tối đa 3 khúc cùng lúc, ghép lại. Một khúc lỗi thì dừng cả lượt. */
async function hearLong(videoId: string, blob: Blob, duration: number, language: AiPrefs["language"], onPart?: (done: number, total: number) => void): Promise<HeardSpeech> {
  const parts = audioParts(duration, PLAN_LIMITS.paid.sttVideoSeconds);
  const heard: (Omit<HeardSpeech, "words"> & { part: AudioPart; words: TWord[] })[] = [];
  const sending = new Set<Promise<void>>();
  onPart?.(0, parts.length);
  await eachAudioPart(blob, parts, async (part, mp3) => {
    const p = api.transcribePart(videoId, part.start, mp3, language).then((r) => {
      heard.push({ ...r, part });
      onPart?.(heard.length, parts.length);
      sending.delete(p);
    });
    sending.add(p);
    p.catch(() => undefined); // lỗi được ném ở `await` bên dưới
    if (sending.size >= SENDING) await Promise.race(sending);
  });
  await Promise.all(sending);
  heard.sort((a, b) => a.part.start - b.part.start);
  const main = heard.reduce((a, b) => (b.words.length > a.words.length ? b : a));
  return { provider: main.provider, model: main.model, language: main.language, words: joinParts(heard) };
}

/**
 * AI xem và nghe video từ phía trình duyệt: tách âm thanh + cắt vài khung hình → gửi lên nhận dạng giọng nói, xem hình và soạn caption.
 * `source` là chính File vừa tải lên (khỏi tải lại) hoặc video đã lưu (tải bằng link có chữ ký). Video không có tiếng thì vẫn gửi khung
 * hình (AI chỉ xem); không có cả hai thì báo bằng câu dễ hiểu. Gói Miễn phí nghe 10 phút đầu, gói Trả phí nghe hết video dài (`onPart` báo tiến độ).
 */
export async function analyzeVideo(videoId: string, source: Blob | (() => Promise<Blob>), language: AiPrefs["language"], onPart?: (done: number, total: number) => void): Promise<AnalyzeResult> {
  const blob = typeof source === "function" ? await source() : source;
  const duration = (await videoMeta(blob))?.duration ?? 0;
  const long = duration > MAX_AUDIO_SECONDS && (await api.usage()).plan === "paid";
  const [audio, frames] = await Promise.all([
    (long ? hearLong(videoId, blob, duration, language, onPart) : extractAudio(blob).then((r) => r.wav)).catch((e): null => {
      if (e instanceof NoAudioError) return null;
      throw e;
    }),
    extractFrames(blob),
  ]);
  if (!audio && !frames.length) throw new ApiError("Không đọc được video này (không có tiếng và trình duyệt không cắt được hình).", 0);
  return api.analyzeVideo(videoId, audio, language, frames);
}

/** Tải video đã lưu về làm nguồn cho analyzeVideo (link có chữ ký 1 giờ). */
export async function fetchSavedVideo(videoId: string): Promise<Blob> {
  const { url } = await api.videoUrl(videoId);
  if (!url) throw new ApiError("Không mở được video để phân tích.", 0);
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new ApiError("Không tải được video để phân tích.", 0);
  }
  if (!res.ok) throw new ApiError("Không tải được video để phân tích.", res.status);
  return res.blob();
}
