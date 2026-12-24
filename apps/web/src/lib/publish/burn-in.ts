"use client";

import { SUB_FONT, toAss, type SubLine, type SubStyle } from "./subtitles";
import type { TWord } from "./transcript";
import { MAX_STORAGE_OBJECT_BYTES } from "@/lib/limits";

/**
 * In phụ đề thẳng vào video bằng ffmpeg.wasm (bản một luồng: không cần SharedArrayBuffer nên chạy ở mọi trang).
 * Mọi thứ xảy ra TRONG TRÌNH DUYỆT; video không rời máy cho tới khi người dùng bấm lưu bản đã in.
 * Lõi ffmpeg (~31 MB) tải từ CDN lần đầu cần dùng rồi được trình duyệt giữ lại; font Noto Sans lấy từ chính Cerno.
 */
const CORE_VERSION = "0.12.10";
const CORE_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/umd`;

export type BurnQuality = "fast" | "keep";

export class BurnError extends Error {}

export const QUALITY_LABEL: Record<BurnQuality, string> = {
  fast: "Nhanh (cạnh ngắn tối đa 720px)",
  keep: "Giữ độ phân giải gốc (chậm hơn)",
};

interface Loaded {
  ffmpeg: import("@ffmpeg/ffmpeg").FFmpeg;
}
let loading: Promise<Loaded> | null = null;

/** Nạp ffmpeg.wasm (dùng chung với trình sửa video nhanh: lib/publish/video-render.ts). */
export async function load(onStage: (s: string) => void): Promise<Loaded> {
  if (!loading) {
    loading = (async () => {
      onStage("Đang tải bộ xử lý video (lần đầu mất khoảng một phút)…");
      const [{ FFmpeg }, { toBlobURL }] = await Promise.all([import("@ffmpeg/ffmpeg"), import("@ffmpeg/util")]);
      const ffmpeg = new FFmpeg();
      await ffmpeg.load({
        coreURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.wasm`, "application/wasm"),
      });
      return { ffmpeg };
    })().catch((e) => {
      loading = null; // lần sau thử lại từ đầu
      throw new BurnError("Không tải được bộ xử lý video. Kiểm tra kết nối mạng rồi thử lại.", { cause: e });
    });
  }
  return loading;
}

/** Kích thước đầu ra: giữ tỉ lệ, số chẵn (libx264 yêu cầu); `fast` hạ cạnh ngắn xuống tối đa 720. */
export function outputSize(w: number, h: number, quality: BurnQuality): { w: number; h: number } {
  let scale = 1;
  if (quality === "fast") scale = Math.min(1, 720 / Math.max(1, Math.min(w, h)));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { w: even(w), h: even(h) };
}

export const FONTS = ["NotoSans-Regular.ttf", "NotoSans-Bold.ttf"];

export async function fetchBuf(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new BurnError("Không tải được font chữ cho phụ đề.");
  return new Uint8Array(await res.arrayBuffer());
}

export interface BurnInput {
  file: Blob;
  /** Kích thước khung hình gốc (đọc từ thẻ video). */
  width: number;
  height: number;
  lines: SubLine[];
  style: SubStyle;
  /** Mốc từng từ của lời thoại (cho phụ đề nhảy màu). */
  words?: TWord[];
  quality: BurnQuality;
  onProgress?: (pct: number) => void;
  onStage?: (stage: string) => void;
  signal?: AbortSignal;
}

/** Hủy giữa chừng: dừng hẳn ffmpeg (lần sau nạp lại). */
export async function abort() {
  const l = await loading?.catch(() => null);
  l?.ffmpeg.terminate();
  loading = null;
}

export async function burnSubtitles(input: BurnInput): Promise<Blob> {
  const stage = input.onStage ?? (() => {});
  const { ffmpeg } = await load(stage);
  const out = outputSize(input.width, input.height, input.quality);
  const ass = toAss(input.lines, input.style, out.w, out.h, SUB_FONT, input.words);

  const onAbort = () => void abort();
  input.signal?.addEventListener("abort", onAbort);
  let lastLog = "";
  const onProgress = ({ progress }: { progress: number }) => input.onProgress?.(Math.max(0, Math.min(99, Math.round(progress * 100))));
  const onLog = ({ message }: { message: string }) => {
    lastLog = message;
  };
  ffmpeg.on("progress", onProgress);
  ffmpeg.on("log", onLog);
  const files = ["in.mp4", "sub.ass", "out.mp4"];
  try {
    stage("Đang chuẩn bị video và font chữ…");
    await ffmpeg.createDir("/fonts").catch(() => undefined);
    for (const f of FONTS) await ffmpeg.writeFile(`/fonts/${f}`, await fetchBuf(`/fonts/subtitle/${f}`));
    await ffmpeg.writeFile("in.mp4", new Uint8Array(await input.file.arrayBuffer()));
    await ffmpeg.writeFile("sub.ass", ass);
    if (input.signal?.aborted) throw new BurnError("Đã hủy.");

    stage("Đang in phụ đề vào video… (giữ nguyên tab này)");
    const crf = input.quality === "fast" ? "28" : "24";
    const code = await ffmpeg.exec([
      "-i", "in.mp4",
      "-vf", `scale=${out.w}:${out.h},ass=sub.ass:fontsdir=/fonts`,
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", crf, "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      "-y", "out.mp4",
    ]);
    if (input.signal?.aborted) throw new BurnError("Đã hủy.");
    if (code !== 0) {
      console.warn("[ffmpeg]", lastLog);
      throw new BurnError("Không in được phụ đề vào video này (định dạng chưa hỗ trợ?).");
    }
    const data = (await ffmpeg.readFile("out.mp4")) as Uint8Array;
    if (!data.byteLength) throw new BurnError("Không in được phụ đề vào video này.");
    // Sao chép ra bộ nhớ của trang (dữ liệu gốc thuộc worker).
    const blob = new Blob([new Uint8Array(data)], { type: "video/mp4" });
    if (blob.size > MAX_STORAGE_OBJECT_BYTES) throw new BurnError(`Bản có phụ đề nặng ${(blob.size / 1024 / 1024).toFixed(0)} MB, vượt ${MAX_STORAGE_OBJECT_BYTES / 1024 / 1024} MB. Hãy in lại ở chế độ Nhanh.`);
    input.onProgress?.(100);
    return blob;
  } catch (e) {
    if (e instanceof BurnError) throw e;
    if (input.signal?.aborted) throw new BurnError("Đã hủy.");
    console.warn("[ffmpeg]", e);
    throw new BurnError("Trình duyệt hết bộ nhớ hoặc không xử lý được video này. Thử video ngắn hơn hoặc chế độ Nhanh.");
  } finally {
    input.signal?.removeEventListener("abort", onAbort);
    ffmpeg.off("progress", onProgress);
    ffmpeg.off("log", onLog);
    for (const f of files) await ffmpeg.deleteFile(f).catch(() => undefined);
    for (const f of FONTS) await ffmpeg.deleteFile(`/fonts/${f}`).catch(() => undefined);
  }
}
