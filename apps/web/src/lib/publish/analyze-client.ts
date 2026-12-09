import { api, ApiError, type AiPrefs, type AnalyzeResult } from "@/components/publish/api";
import { extractAudio, NoAudioError } from "./audio-extract";
import { extractFrames } from "./frame-extract";

/**
 * AI xem và nghe video từ phía trình duyệt: tách âm thanh + cắt vài khung hình → gửi lên nhận dạng giọng nói, xem hình và soạn caption.
 * `source` là chính File vừa tải lên (khỏi tải lại) hoặc video đã lưu (tải bằng link có chữ ký). Video không có tiếng thì vẫn gửi khung
 * hình (AI chỉ xem); không có cả hai thì báo bằng câu dễ hiểu.
 */
export async function analyzeVideo(videoId: string, source: Blob | (() => Promise<Blob>), language: AiPrefs["language"]): Promise<AnalyzeResult> {
  const blob = typeof source === "function" ? await source() : source;
  const [audio, frames] = await Promise.all([
    extractAudio(blob).then(
      (r) => r.wav as Blob | null,
      (e) => {
        if (e instanceof NoAudioError) return null;
        throw e;
      },
    ),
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
