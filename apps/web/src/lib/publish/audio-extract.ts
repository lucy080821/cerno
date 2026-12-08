import { downmix, encodeWav } from "./wav";
import { MAX_AUDIO_SECONDS, STT_SAMPLE_RATE } from "./transcript";

/** Video không có tiếng, hoặc trình duyệt không giải mã được âm thanh của nó. */
export class NoAudioError extends Error {
  constructor() {
    super("Không đọc được âm thanh của video này.");
  }
}

/**
 * Tách âm thanh của video thành WAV 16 kHz mono (~1,9 MB/phút) ngay trên trình duyệt: chỉ phần tiếng nhẹ này được gửi đi nhận dạng,
 * không phải cả video. Chỉ lấy tối đa 10 phút đầu (giới hạn 25 MB của dịch vụ nhận dạng).
 */
export async function extractAudio(src: Blob): Promise<{ wav: Blob; seconds: number; truncated: boolean }> {
  const Ctx = typeof window !== "undefined" ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined;
  if (!Ctx) throw new NoAudioError();
  const ctx = new Ctx({ sampleRate: STT_SAMPLE_RATE });
  try {
    const buf = await ctx.decodeAudioData(await src.arrayBuffer());
    if (buf.length < STT_SAMPLE_RATE / 2) throw new NoAudioError();
    const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    let mono = downmix(channels);
    // decodeAudioData đưa về đúng tần số của ctx; nếu trình duyệt bỏ qua yêu cầu thì lấy mẫu lại thô theo tỉ lệ.
    if (buf.sampleRate !== STT_SAMPLE_RATE) {
      const ratio = buf.sampleRate / STT_SAMPLE_RATE;
      const out = new Float32Array(Math.floor(mono.length / ratio));
      for (let i = 0; i < out.length; i++) out[i] = mono[Math.floor(i * ratio)];
      mono = out;
    }
    const max = MAX_AUDIO_SECONDS * STT_SAMPLE_RATE;
    const truncated = mono.length > max;
    if (truncated) mono = mono.subarray(0, max);
    return { wav: new Blob([encodeWav(mono, STT_SAMPLE_RATE) as BlobPart], { type: "audio/wav" }), seconds: mono.length / STT_SAMPLE_RATE, truncated };
  } catch (e) {
    throw e instanceof NoAudioError ? e : new NoAudioError();
  } finally {
    void ctx.close().catch(() => undefined);
  }
}
