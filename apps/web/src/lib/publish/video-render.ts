"use client";

import { MAX_VIDEO_BYTES } from "@/lib/limits";
import { BurnError, FONTS, abort, fetchBuf, load } from "./burn-in";
import { toAss, type SubLine, type SubStyle } from "./subtitles";
import type { TWord } from "./transcript";
import { downmix } from "./wav";
import {
  EDIT_FONT, buildFfmpegArgs, canStreamCopy, cleanOnlyArgs, logHasAudio, streamCopy, projectDuration, renderSize, verticalSize, textsToAss, type EditProject, type EditQuality, type EditSource,
} from "./video-edit";

/**
 * Xuất dự án của trình sửa video nhanh bằng ffmpeg.wasm, HOÀN TOÀN trong trình duyệt (cùng lõi với in phụ đề, lib/publish/burn-in.ts).
 * Video chỉ rời máy khi người dùng tải bản đã xuất lên thư viện.
 */
export class EditError extends BurnError {}

export interface RenderInput {
  project: EditProject;
  sources: Record<string, EditSource & { blob: Blob }>;
  quality: EditQuality;
  /** Khung dọc 9:16 nền mờ (Short). */
  vertical?: boolean;
  /** In thêm phụ đề (mốc giờ theo dải đã ghép). */
  subs?: { lines: SubLine[]; style: SubStyle; words: TWord[] };
  onProgress?: (pct: number) => void;
  onStage?: (s: string) => void;
  signal?: AbortSignal;
}

const timeOf = (msg: string): number | null => {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(msg);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
};

export async function renderProject(input: RenderInput): Promise<Blob> {
  const stage = input.onStage ?? (() => {});
  const { ffmpeg } = await load(stage);
  const { project } = input;
  const used = new Set([
    ...project.clips.map((c) => c.src),
    ...project.broll.map((b) => b.src),
    ...(project.images ?? []).map((x) => x.src),
    ...(project.audio ?? []).map((x) => x.src),
  ]);
  const first = input.sources[project.clips[0]!.src]!;
  const out = input.vertical ? verticalSize(input.quality) : renderSize(first.width || 1280, first.height || 720, input.quality);
  const total = Math.max(0.1, projectDuration(project));

  const onAbort = () => void abort();
  input.signal?.addEventListener("abort", onAbort);
  let log = "";
  const onLog = ({ message }: { message: string }) => {
    log = (log + "\n" + message).slice(-4000);
    const t = timeOf(message);
    if (t !== null) input.onProgress?.(Math.max(0, Math.min(99, Math.round((t / total) * 100))));
  };
  ffmpeg.on("log", onLog);
  const written: string[] = [];
  const { subs } = input;
  const fonts = project.texts.length > 0 || !!subs;
  try {
    stage("Đang chuẩn bị các đoạn video…");
    const sources: Record<string, EditSource> = {};
    for (const id of used) {
      const s = input.sources[id];
      if (!s) continue;
      await ffmpeg.writeFile(s.file, new Uint8Array(await s.blob.arrayBuffer()));
      written.push(s.file);
      let hasAudio = false;
      if (s.kind === "video") {
        log = "";
        await ffmpeg.exec(["-hide_banner", "-i", s.file]).catch(() => 1);
        hasAudio = logHasAudio(log);
      }
      sources[id] = { ...s, hasAudio };
      if (input.signal?.aborted) throw new EditError("Đã hủy.");
    }
    if (fonts) {
      await ffmpeg.createDir("/fonts").catch(() => undefined);
      for (const f of FONTS) await ffmpeg.writeFile(`/fonts/${f}`, await fetchBuf(`/fonts/subtitle/${f}`));
      await ffmpeg.writeFile("texts.ass", textsToAss(project.texts, out.w, out.h, EDIT_FONT));
      written.push("texts.ass");
      if (subs) {
        await ffmpeg.writeFile("subs.ass", toAss(subs.lines, subs.style, out.w, out.h, EDIT_FONT, subs.words));
        written.push("subs.ass");
      }
    }
    if (!subs && canStreamCopy(project, sources, input.vertical)) {
      stage("Đang cắt ghép nhanh (không mã hoá lại)…");
      const { list, args: cargs } = streamCopy(project, sources, "list.txt", "edit-out.mp4");
      await ffmpeg.writeFile("list.txt", list);
      written.push("list.txt", "edit-out.mp4");
      log = "";
      const ok = (await ffmpeg.exec(cargs).catch(() => 1)) === 0;
      if (input.signal?.aborted) throw new EditError("Đã hủy.");
      if (ok) {
        const d = (await ffmpeg.readFile("edit-out.mp4")) as Uint8Array;
        if (d.byteLength && d.byteLength <= MAX_VIDEO_BYTES) {
          input.onProgress?.(100);
          return new Blob([new Uint8Array(d)], { type: "video/mp4" });
        }
      }
      // Không sao chép được (codec lạ, quá lớn): rơi về mã hoá lại bên dưới.
    }
    const clean = subs || input.vertical ? null : cleanOnlyArgs(project, sources, "edit-out.mp4");
    stage(clean ? "Đang làm sạch âm thanh… (giữ nguyên tab này)" : "Đang xuất video… (giữ nguyên tab này)");
    log = "";
    const full = () => buildFfmpegArgs(project, sources, out, { assFile: fonts ? "texts.ass" : undefined, subFile: subs ? "subs.ass" : undefined, output: "edit-out.mp4", blurFill: input.vertical, crf: input.quality === "fast" ? 27 : 23 });
    written.push("edit-out.mp4");
    let code = await ffmpeg.exec(clean ?? full());
    // Hình không sao chép được sang MP4 (vd WebM codec lạ): mã hoá lại cả hình.
    if (clean && code !== 0 && !input.signal?.aborted) code = await ffmpeg.exec(full());
    if (input.signal?.aborted) throw new EditError("Đã hủy.");
    if (code !== 0) {
      console.warn("[ffmpeg edit]", log);
      throw new EditError("Không xuất được video (định dạng chưa hỗ trợ?). Bạn có thể bỏ qua bước sửa và tải bản gốc.");
    }
    const data = (await ffmpeg.readFile("edit-out.mp4")) as Uint8Array;
    if (!data.byteLength) throw new EditError("Không xuất được video.");
    const blob = new Blob([new Uint8Array(data)], { type: "video/mp4" });
    if (blob.size > MAX_VIDEO_BYTES) throw new EditError("Video sau khi sửa quá lớn. Hãy xuất ở chế độ Nhanh.");
    input.onProgress?.(100);
    return blob;
  } catch (e) {
    if (e instanceof BurnError) throw e;
    if (input.signal?.aborted) throw new EditError("Đã hủy.");
    console.warn("[ffmpeg edit]", e);
    throw new EditError("Trình duyệt hết bộ nhớ hoặc không xử lý được video này. Thử video ngắn hơn, chế độ Nhanh, hoặc bỏ qua bước sửa.");
  } finally {
    input.signal?.removeEventListener("abort", onAbort);
    ffmpeg.off("log", onLog);
    for (const f of written) await ffmpeg.deleteFile(f).catch(() => undefined);
    if (fonts) for (const f of FONTS) await ffmpeg.deleteFile(`/fonts/${f}`).catch(() => undefined);
  }
}

/** Âm thanh mono của một file (để tìm khoảng lặng). Trình duyệt không giải mã được thì null. */
export async function decodeMono(blob: Blob, rate = 8000): Promise<{ samples: Float32Array; rate: number } | null> {
  const Ctx = typeof window !== "undefined" ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined;
  if (!Ctx) return null;
  const ctx = new Ctx({ sampleRate: rate });
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    return { samples: downmix(channels), rate: buf.sampleRate };
  } catch {
    return null;
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

/** Đọc thời lượng + kích thước của một video (blob hoặc link). */
export function videoMeta(src: Blob | string): Promise<{ duration: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = typeof src === "string" ? src : URL.createObjectURL(src);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const done = (r: { duration: number; width: number; height: number } | null) => {
      clearTimeout(timer);
      if (typeof src !== "string") URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => done(null), 15000);
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) && v.duration > 0 ? { duration: v.duration, width: v.videoWidth, height: v.videoHeight } : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}
