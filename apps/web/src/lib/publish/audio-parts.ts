"use client";

import { NoAudioError } from "./audio-extract";
import { load } from "./burn-in";
import type { AudioPart } from "./transcript";

/** Bộ xử lý video dùng chung một tiến trình: các lần tách âm thanh xếp hàng để không dùng chung tên file. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Tách âm thanh của video dài thành từng khúc MP3 (đơn âm, 16 kHz) và đưa lần lượt cho `each`. Video được GẮN vào bộ xử lý (WORKERFS) chứ không chép,
 * nên file 1 GB không làm đầy bộ nhớ như `decodeAudioData`.
 */
export function eachAudioPart(blob: Blob, parts: AudioPart[], each: (part: AudioPart, mp3: Blob) => Promise<void>): Promise<void> {
  const run = async () => {
    const { ffmpeg } = await load(() => undefined);
    const dir = "/heard";
    const out = "heard.mp3";
    await ffmpeg.createDir(dir).catch(() => undefined);
    await ffmpeg.mount("WORKERFS" as Parameters<typeof ffmpeg.mount>[0], { blobs: [{ name: "in", data: blob }] }, dir);
    try {
      for (const p of parts) {
        const code = await ffmpeg.exec(["-hide_banner", "-y", "-ss", String(p.from), "-t", String(p.to - p.from), "-i", `${dir}/in`, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", out]);
        const data = code === 0 ? ((await ffmpeg.readFile(out).catch(() => null)) as Uint8Array | null) : null;
        if (!data || data.byteLength < 1000) {
          if (p.start === 0) throw new NoAudioError();
          break; // tiếng hết sớm hơn hình
        }
        await each(p, new Blob([new Uint8Array(data)], { type: "audio/mpeg" }));
      }
    } finally {
      await ffmpeg.deleteFile(out).catch(() => undefined);
      await ffmpeg.unmount(dir).catch(() => undefined);
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
