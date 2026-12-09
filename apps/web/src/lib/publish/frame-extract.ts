import { FRAME_COUNT, FRAME_MAX_SIDE, MAX_FRAME_BYTES, frameSize, frameTimes } from "./frames";

const SEEK_TIMEOUT = 8_000;

function waitFor(el: HTMLVideoElement, ev: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => done(new Error("timeout")), ms);
    const ok = () => done();
    const bad = () => done(new Error("video error"));
    function done(err?: Error) {
      clearTimeout(t);
      el.removeEventListener(ev, ok);
      el.removeEventListener("error", bad);
      err ? reject(err) : resolve();
    }
    el.addEventListener(ev, ok, { once: true });
    el.addEventListener("error", bad, { once: true });
  });
}

const toJpeg = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));

/**
 * Cắt vài khung hình đều nhau từ video ngay trên trình duyệt (thu nhỏ, JPEG) để AI xem hình. Làm hết sức: khung nào hỏng thì bỏ,
 * không có khung nào (trình duyệt không giải mã được video...) thì trả mảng rỗng, không ném lỗi.
 */
export async function extractFrames(src: Blob, count = FRAME_COUNT): Promise<Blob[]> {
  if (typeof document === "undefined") return [];
  const url = URL.createObjectURL(src);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    if (video.readyState < 1) await waitFor(video, "loadedmetadata", SEEK_TIMEOUT);
    const { w, h } = frameSize(video.videoWidth, video.videoHeight, FRAME_MAX_SIDE);
    if (!w || !h) return [];
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];
    const out: Blob[] = [];
    for (const t of frameTimes(video.duration, count)) {
      try {
        video.currentTime = Math.min(t, Math.max(0, video.duration - 0.05));
        await waitFor(video, "seeked", SEEK_TIMEOUT);
        ctx.drawImage(video, 0, 0, w, h);
        let blob = await toJpeg(canvas, 0.72);
        if (blob && blob.size > MAX_FRAME_BYTES) blob = await toJpeg(canvas, 0.5);
        if (blob && blob.size <= MAX_FRAME_BYTES) out.push(blob);
      } catch {
        /* bỏ khung này */
      }
    }
    return out;
  } catch {
    return [];
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
