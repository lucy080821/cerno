"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SUB_PRESETS, fmtClock, parseClock } from "@/lib/publish/subtitles";
import { shortSubs, watermark, SHORT_MAX_SEC, SHORT_MIN_SEC, type RepurposeClip } from "@/lib/publish/repurpose";
import { newId } from "@/lib/publish/video-edit";
import { renderProject, EditError } from "@/lib/publish/video-render";
import { videoMeta } from "@/lib/publish/video-render";
import type { TSegment, TWord } from "@/lib/publish/transcript";
import type { VideoItem } from "@/lib/publish/types";
import { showPlanLimit } from "@/lib/upgrade";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, api, uploadVideo } from "./api";
import { SubPresets } from "./SubPresets";
import m from "./subtitles.module.css";
import s from "./repurpose.module.css";

type Row = RepurposeClip & { on: boolean };

/**
 * Tách video dài thành nhiều Short (gói Miễn phí thử vài video, có dấu Cerno): AI chọn đoạn hay từ lời thoại, người dùng duyệt, rồi trình duyệt cắt từng đoạn sang khung dọc 9:16
 * nền mờ + in phụ đề (ffmpeg.wasm) và tải lên thư viện thành video MỚI (video gốc không đổi; mô tả lấy từ lý do của AI để viết caption được ngay).
 */
export function RepurposeDialog({ video, onClose, onDone }: { video: VideoItem; onClose: () => void; onDone: () => void }) {
  const dialog = useDialog();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [segs, setSegs] = useState<TSegment[]>([]);
  const [words, setWords] = useState<TWord[]>([]);
  const [preset, setPreset] = useState("pop");
  /** Lượt dùng thử còn lại SAU video này (gói Miễn phí); null = gói có tính năng này. */
  const [trialLeft, setTrialLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState<{ label: string; pct: number } | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => {
    api.repurposeSuggest(video.id)
      .then((r) => {
        setSegs(r.segments);
        setWords(r.words);
        setTrialLeft(r.trialLeft);
        setRows(r.clips.map((c) => ({ ...c, on: true })));
      })
      .catch(async (e) => {
        onClose();
        if (e instanceof ApiError && e.body.code === "plan_limit") await showPlanLimit(dialog, e.message);
        else await dialog.alert({ title: "Chưa tách được Short", message: e instanceof ApiError ? e.message : "Thử lại sau." });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id]);

  const patch = (i: number, p: Partial<Row>) => setRows((r) => r && r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const chosen = rows?.filter((r) => r.on && r.end - r.start >= SHORT_MIN_SEC && r.end - r.start <= SHORT_MAX_SEC) ?? [];

  async function run() {
    const { url } = await api.videoUrl(video.id);
    if (!url) throw new ApiError("Video này chưa sẵn sàng.", 409);
    setBusy({ label: "Đang tải video về trình duyệt…", pct: 0 });
    const res = await fetch(url);
    if (!res.ok) throw new ApiError("Không tải được video từ thư viện.", res.status);
    const blob = await res.blob();
    const meta = (await videoMeta(blob)) ?? { duration: video.durationSec ?? 0, width: 1920, height: 1080 };
    ctrl.current = new AbortController();
    let n = 0;
    for (const c of chosen) {
      n++;
      const label = `Short ${n}/${chosen.length}`;
      const src = { id: "main", file: "in0.mp4", name: video.title, duration: meta.duration, width: meta.width, height: meta.height, kind: "video" as const, blob };
      const out = await renderProject({
        project: { clips: [{ id: newId("c"), src: "main", in: c.start, out: c.end }], broll: [], texts: trialLeft === null ? [] : [watermark(c.end - c.start)] },
        sources: { main: src },
        quality: "fast",
        vertical: true,
        subs: { ...shortSubs(segs, words, c.start, c.end), style: { ...SUB_PRESETS.find((x) => x.id === preset)!.style, position: "bottom" } },
        signal: ctrl.current.signal,
        onStage: (st) => setBusy((b) => ({ label: `${label}: ${st}`, pct: b?.pct ?? 0 })),
        onProgress: (p) => setBusy({ label, pct: p }),
      });
      const name = `${(c.title || `${video.title} short ${n}`).replace(/[\\/:*?"<>|]/g, " ").slice(0, 60)}.mp4`;
      setBusy({ label: `${label}: đang tải lên thư viện…`, pct: 100 });
      const id = await uploadVideo(new File([out], name, { type: "video/mp4" }), () => undefined);
      await api.updateVideo(id, { title: c.title || name.replace(/\.mp4$/, ""), note: c.reason || c.title, tags: ["short"] }).catch(() => undefined);
    }
  }

  async function start() {
    try {
      await run();
      onDone();
      onClose();
      await dialog.alert({ title: "Đã tạo Short", message: `Đã lưu ${chosen.length} Short vào thư viện (khung dọc 9:16, có phụ đề). Video gốc giữ nguyên. Mở từng Short để soạn bài.` });
    } catch (e) {
      setBusy(null);
      if (e instanceof EditError || e instanceof ApiError) await dialog.alert({ title: "Chưa tạo được Short", message: e.message });
      else await dialog.alert({ title: "Chưa tạo được Short", message: "Trình duyệt hết bộ nhớ hoặc có lỗi. Thử ít đoạn hơn hoặc video ngắn hơn." });
    }
  }

  // Đưa ra ngoài bảng chi tiết (khung dính có lớp riêng) để phủ được cả thanh trên.
  return createPortal(
    <div className={m.overlay} role="dialog" aria-modal="true">
      <div className={m.modal} style={{ width: "min(720px, 100%)" }}>
        <div className={m.head}>
          <strong>Tách thành Short</strong>
          <span className={m.sub} data-i18n-skip>{video.title}</span>
          <button className={m.x} onClick={() => { ctrl.current?.abort(); onClose(); }} aria-label="Đóng">×</button>
        </div>
        {!rows ? (
          <div className={m.pad}><Spinner size={28} label="AI đang đọc lời thoại và chọn đoạn hay…" /></div>
        ) : (
          <>
            <div className={s.list}>
              {rows.map((r, i) => (
                <div key={i} className={s.item} data-on={r.on ? "1" : "0"}>
                  <input type="checkbox" checked={r.on} disabled={!!busy} onChange={(e) => patch(i, { on: e.target.checked })} aria-label="Chọn đoạn này" />
                  <div>
                    <input className={s.title} value={r.title} disabled={!!busy} maxLength={80} onChange={(e) => patch(i, { title: e.target.value })} />
                    <div className={s.times}>
                      <input className={s.time} defaultValue={fmtClock(r.start)} disabled={!!busy} onBlur={(e) => { const t = parseClock(e.target.value); if (t !== null) patch(i, { start: t }); }} aria-label="Bắt đầu" />
                      <span>→</span>
                      <input className={s.time} defaultValue={fmtClock(r.end)} disabled={!!busy} onBlur={(e) => { const t = parseClock(e.target.value); if (t !== null) patch(i, { end: t }); }} aria-label="Kết thúc" />
                      <span className={s.why}>{`${Math.round(r.end - r.start)} giây`}</span>
                    </div>
                    <div className={s.why} data-i18n-skip>{r.reason}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className={s.presets}>
              <span>Kiểu phụ đề</span>
              <SubPresets isOn={(x) => x.id === preset} disabled={!!busy} onPick={(x) => setPreset(x.id)} />
            </div>
            {trialLeft !== null && (
              <p className={s.trial}>
                {trialLeft > 0 ? `Bạn đang dùng thử, còn ${trialLeft} video nữa. Short tạo ra có dòng "Làm bằng Cerno" ở đầu.` : "Đây là video dùng thử cuối cùng. Short tạo ra có dòng \"Làm bằng Cerno\" ở đầu."}{" "}
                <Link href="/upgrade">Nâng cấp để tách không giới hạn và bỏ dòng này</Link>
              </p>
            )}
            <div className={s.foot}>
              {busy ? <><span>{busy.label}</span><div className={s.bar}><span style={{ width: `${busy.pct}%` }} /></div></> : <span className={m.hint}>{`Mỗi Short dài ${SHORT_MIN_SEC}–${SHORT_MAX_SEC} giây, khung dọc 9:16 nền mờ, có phụ đề. Chạy ở trình duyệt nên chậm với video dài.`}</span>}
              <button className={s.go} disabled={!!busy || chosen.length === 0} onClick={() => void start()}>{`Tạo ${chosen.length} Short`}</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
