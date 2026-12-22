"use client";

import { useCallback, useEffect, useState } from "react";
import { analyzeVideo, fetchSavedVideo } from "@/lib/publish/analyze-client";
import type { VideoItem } from "@/lib/publish/types";
import { Spinner } from "@/components/Spinner";
import { ApiError, api, type VideoAnalysis } from "./api";
import { SubtitleEditor } from "./SubtitleEditor";
import { useAnalysisSettings } from "./use-analysis-settings";
import s from "./library.module.css";

/** Khung "AI đọc video" trong màn chi tiết: trạng thái, lời thoại đã nhận dạng và nút phân tích tay (hoặc phân tích lại). */
export function AnalysisPanel({ video, onChanged }: { video: VideoItem; onChanged: () => Promise<void> | void }) {
  const settings = useAnalysisSettings();
  const [a, setA] = useState<VideoAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [openVisual, setOpenVisual] = useState(false);
  const [subs, setSubs] = useState(false);
  const [termBusy, setTermBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api.videoUrl(video.id).catch(() => null);
    if (r?.analysis) setA(r.analysis);
  }, [video.id]);
  useEffect(() => void load(), [load]);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      await analyzeVideo(video.id, () => fetchSavedVideo(video.id), settings.language);
      await load();
      await onChanged();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "AI chưa đọc được video.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function resolveTerm(t: { wrong: string; right: string }, accept: boolean) {
    setTermBusy(true);
    setMsg(null);
    try {
      await api.resolveTerm(video.id, { ...t, accept });
      await load();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "Chưa lưu được, thử lại sau.");
    } finally {
      setTermBusy(false);
    }
  }

  const status = busy ? "running" : a?.status ?? "none";
  const label =
    status === "running" ? "Đang phân tích…" : status === "done" ? (a?.transcript && a?.visual ? "Đã nghe lời thoại và xem hình" : a?.visual ? "Đã xem hình (không có lời thoại)" : `Đã đọc lời thoại${a?.language ? ` (${a.language})` : ""}`) : status === "no_speech" ? "Không nghe được lời thoại hay xem được hình" : status === "failed" ? "Phân tích lỗi" : "Chưa phân tích";
  return (
    <div className={s.ai}>
      <p className={s.aiHead}>AI đọc video</p>
      <p className={s.aiLine}>
        {status === "running" && <Spinner size={12} inline />}
        {label}
      </p>
      {(msg || (status === "failed" && a?.error)) && <p className={s.aiErr}>{msg ?? a?.error}</p>}
      {status === "done" && a?.error && <p className={s.faint}>{a.error}</p>}
      {a?.transcript && (
        <>
          <button className={s.textBtnSmall} onClick={() => setOpen((v) => !v)}>{open ? "Ẩn lời thoại" : "Xem lời thoại"}</button>
          {open && <p className={s.aiTranscript} data-i18n-skip>{a.transcript}</p>}
        </>
      )}
      {a?.visual && (
        <>
          <button className={s.textBtnSmall} onClick={() => setOpenVisual((v) => !v)}>{openVisual ? "Ẩn mô tả hình ảnh" : "Xem mô tả hình ảnh"}</button>
          {openVisual && <p className={s.aiTranscript} data-i18n-skip>{a.visual}</p>}
        </>
      )}
      {!!a?.terms?.length && (
        <div className={s.aiTerms}>
          <p className={s.aiLine}>AI nghi máy nghe sai các thuật ngữ sau:</p>
          {a.terms.map((t) => (
            <div key={t.wrong} className={s.aiTerm}>
              <span data-i18n-skip>{t.wrong} → <b>{t.right}</b></span>
              <button className={s.textBtnSmall} disabled={busy || termBusy} onClick={() => resolveTerm(t, true)}>Sửa và nhớ</button>
              <button className={s.textBtnSmall} disabled={busy || termBusy} onClick={() => resolveTerm(t, false)}>Bỏ qua</button>
            </div>
          ))}
        </div>
      )}
      <button className={s.textBtnSmall} onClick={() => setSubs(true)} disabled={busy}>Tạo phụ đề</button>
      {subs && <SubtitleEditor video={video} onClose={() => setSubs(false)} onChanged={onChanged} />}
      <button className={s.textBtnSmall} onClick={run} disabled={busy}>{status === "done" || status === "no_speech" ? "Phân tích lại" : "Phân tích bằng AI"}</button>
    </div>
  );
}
