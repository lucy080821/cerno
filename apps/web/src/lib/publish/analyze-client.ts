import { api, ApiError, type AiPrefs, type AnalyzeResult } from "@/components/publish/api";
import { extractAudio, NoAudioError } from "./audio-extract";

/**
 * AI đọc video từ phía trình duyệt: tách âm thanh → gửi lên nhận dạng giọng nói + soạn caption. `source` là chính File vừa tải lên
 * (khỏi tải lại) hoặc video đã lưu (tải bằng link có chữ ký). Lỗi không có tiếng được báo bằng câu dễ hiểu.
 */
export async function analyzeVideo(videoId: string, source: Blob | (() => Promise<Blob>), language: AiPrefs["language"]): Promise<AnalyzeResult> {
  const blob = typeof source === "function" ? await source() : source;
  let wav: Blob;
  try {
    wav = (await extractAudio(blob)).wav;
  } catch (e) {
    if (e instanceof NoAudioError) throw new ApiError("Không đọc được âm thanh của video này (video không có tiếng hoặc định dạng không hỗ trợ).", 0);
    throw e;
  }
  return api.analyzeVideo(videoId, wav, language);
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
