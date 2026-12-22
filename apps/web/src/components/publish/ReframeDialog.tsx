"use client";

import { useEffect, useRef, useState } from "react";
import { FRAMES, frameSize, sameAspect, subtitleChars, type FrameId } from "@/lib/publish/reframe";
import { subtitleTexts } from "@/lib/publish/repurpose";
import type { TSegment } from "@/lib/publish/transcript";
import type { VideoItem } from "@/lib/publish/types";
import { newId, type EditQuality } from "@/lib/publish/video-edit";
import { EditError, renderProject, videoMeta } from "@/lib/publish/video-render";
import { showPlanLimit } from "@/lib/upgrade";
import { useDialog } from "@/components/ui/DialogProvider";
import { ApiError, api, uploadVideo } from "./api";
import m from "./subtitles.module.css";
import s from "./repurpose.module.css";

/**
 * Xuất MỘT video ra nhiều tỉ lệ khung (16:9, 9:16, 1:1, 4:5) một lần: video vừa khung, nền là chính nó làm mờ, in phụ đề nếu có.
 * Chạy ở trình duyệt (ffmpeg.wasm), mỗi bản tải lên thư viện thành video MỚI có thẻ tỉ lệ; video gốc không đổi.
 */
export function ReframeDialog({ video, onClose, onDone }: { video: VideoItem; onClose: () => void; onDone: () => void }) {
  const dialog = useDialog();
  const [picked, setPicked] = useState<Set<FrameId>>(new Set(["9:16"]));
  const [quality, setQuality] = useState<EditQuality>("fast");
  const [subs, setSubs] = useState(true);
  const [lines, setLines] = useState<TSegment[]>([]);
  const [busy, setBusy] = useState<{ label: string; pct: number } | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const src = { w: video.width ?? 0, h: video.height ?? 0 };

  useEffect(() => {
    // Phụ đề: ưu tiên bản người dùng đã sửa, không thì lời thoại nhận dạng.
    api.videoUrl(video.id).then((r) => setLines(r.subtitles?.lines.length ? r.subtitles.lines : (r.analysis?.segments ?? []))).catch(() => undefined);
  }, [video.id]);

  const toggle = (id: FrameId) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = FRAMES.filter((f) => picked.has(f.id) && !sameAspect(src.w, src.h, f));

  async function run() {
    const { url } = await api.videoUrl(video.id);
    if (!url) throw new ApiError("Video này chưa sẵn sàng.", 409);
    setBusy({ label: "Đang tải video về trình duyệt…", pct: 0 });
    const res = await fetch(url);
    if (!res.ok) throw new ApiError("Không tải được video từ thư viện.", res.status);
    const blob = await res.blob();
    const meta = (await videoMeta(blob)) ?? { duration: video.durationSec ?? 0, width: src.w || 1920, height: src.h || 1080 };
    ctrl.current = new AbortController();
    let n = 0;
    for (const f of chosen) {
      n++;
      const label = `${f.id} (${n}/${chosen.length})`;
      const main = { id: "main", file: "in0.mp4", name: video.title, duration: meta.duration, width: meta.width, height: meta.height, kind: "video" as const, blob };
      const out = await renderProject({
        project: { clips: [{ id: newId("c"), src: "main", in: 0, out: meta.duration }], broll: [], texts: subs && lines.length ? subtitleTexts(lines, 0, meta.duration, subtitleChars(f)) : [] },
        sources: { main },
        quality,
        frame: frameSize(f, quality),
        signal: ctrl.current.signal,
        onStage: (st) => setBusy((b) => ({ label: `${label}: ${st}`, pct: b?.pct ?? 0 })),
        onProgress: (p) => setBusy({ label, pct: p }),
      });
      const title = `${video.title} · ${f.id}`.slice(0, 200);
      setBusy({ label: `${label}: đang tải lên thư viện…`, pct: 100 });
      const id = await uploadVideo(new File([out], `${title.replace(/[\\/:*?"<>|]/g, " ")}.mp4`, { type: "video/mp4" }), () => undefined);
      await api.updateVideo(id, { title, tags: [f.id] }).catch(() => undefined);
    }
  }

  async function start() {
    try {
      await run();
      onDone();
      onClose();
      await dialog.alert({ title: "Đã xuất xong", message: `Đã lưu ${chosen.length} bản vào thư viện, mỗi bản có thẻ tỉ lệ riêng. Video gốc giữ nguyên. Mở từng bản để soạn bài cho đúng nền tảng.` });
    } catch (e) {
      setBusy(null);
      if (e instanceof ApiError && e.body.code === "plan_limit") await showPlanLimit(dialog, e.message);
      else if (e instanceof EditError || e instanceof ApiError) await dialog.alert({ title: "Chưa xuất được", message: e.message });
      else await dialog.alert({ title: "Chưa xuất được", message: "Trình duyệt hết bộ nhớ hoặc có lỗi. Thử chế độ Nhanh, bớt số tỉ lệ hoặc video ngắn hơn." });
    }
  }

  return (
    <div className={m.overlay} role="dialog" aria-modal="true">
      <div className={m.modal} style={{ width: "min(560px, 100%)" }}>
        <div className={m.head}>
          <strong>Xuất nhiều tỉ lệ</strong>
          <span className={m.sub} data-i18n-skip>{video.title}</span>
          <button className={m.x} onClick={() => { ctrl.current?.abort(); onClose(); }} aria-label="Đóng">×</button>
        </div>
        <div className={s.list}>
          {FRAMES.map((f) => {
            const same = sameAspect(src.w, src.h, f);
            return (
              <label key={f.id} className={s.item} data-on={picked.has(f.id) && !same ? "1" : "0"}>
                <input type="checkbox" checked={picked.has(f.id) && !same} disabled={!!busy || same} onChange={() => toggle(f.id)} />
                <div>
                  <strong>{f.label}</strong>
                  <div className={s.why}>{same ? "Video gốc đã đúng tỉ lệ này, dùng luôn bản gốc." : f.where}</div>
                </div>
              </label>
            );
          })}
        </div>
        <div className={s.foot} style={{ flexWrap: "wrap" }}>
          <label>
            <input type="checkbox" checked={subs && lines.length > 0} disabled={!!busy || lines.length === 0} onChange={(e) => setSubs(e.target.checked)} />{" "}
            {lines.length ? "In phụ đề vào video" : "In phụ đề (video chưa có lời thoại)"}
          </label>
          <select value={quality} disabled={!!busy} onChange={(e) => setQuality(e.target.value as EditQuality)} aria-label="Chất lượng">
            <option value="fast">Nhanh (cạnh ngắn 720px)</option>
            <option value="keep">Chất lượng cao (cạnh ngắn 1080px)</option>
          </select>
        </div>
        <div className={s.foot}>
          {busy ? <><span>{busy.label}</span><div className={s.bar}><span style={{ width: `${busy.pct}%` }} /></div></> : <span className={m.hint}>Video vừa khung, phần thừa là nền mờ của chính video. Chạy ở trình duyệt nên chậm với video dài.</span>}
          <button className={s.go} disabled={!!busy || chosen.length === 0} onClick={() => void start()}>{`Xuất ${chosen.length} bản`}</button>
        </div>
      </div>
    </div>
  );
}
