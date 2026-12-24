"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { fetchSavedVideo } from "@/lib/publish/analyze-client";
import { PLAN_LIMITS } from "@/lib/limits";
import type { VideoItem } from "@/lib/publish/types";
import { Spinner } from "@/components/Spinner";
import { api, type VideoAnalysis } from "./api";
import { SubtitleEditor } from "./SubtitleEditor";
import { useUsageStore } from "./library-store";
import { useAnalyze } from "./use-analysis-settings";
import s from "./library.module.css";

/** Khung "AI đọc video" trong màn chi tiết: trạng thái, lời thoại đã nhận dạng và nút phân tích tay (hoặc phân tích lại). */
export function AnalysisPanel({ video, onChanged }: { video: VideoItem; onChanged: () => Promise<void> | void }) {
  const analyze = useAnalyze();
  const busy = analyze.busy !== null;
  const freePlan = useUsageStore((st) => st.usage?.plan === "free");
  const [a, setA] = useState<VideoAnalysis | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [openVisual, setOpenVisual] = useState(false);
  const [subs, setSubs] = useState(false);

  const load = useCallback(async () => {
    const r = await api.videoUrl(video.id).catch(() => null);
    if (r?.analysis) setA(r.analysis);
  }, [video.id]);
  useEffect(() => void load(), [load]);

  async function run() {
    setMsg(null);
    const err = await analyze.run(video.id, () => fetchSavedVideo(video.id));
    setMsg(err);
    await load();
    if (!err) await onChanged();
  }

  const status = busy ? "running" : a?.status ?? "none";
  const label =
    status === "running" ? analyze.busy ?? "Đang phân tích…" : status === "done" ? (a?.transcript && a?.visual ? "Đã nghe lời thoại và xem hình" : a?.visual ? "Đã xem hình (không có lời thoại)" : `Đã đọc lời thoại${a?.language ? ` (${a.language})` : ""}`) : status === "no_speech" ? "Không nghe được lời thoại hay xem được hình" : status === "failed" ? "Phân tích lỗi" : "Chưa phân tích";
  const FREE_SEC = PLAN_LIMITS.free.sttVideoSeconds;
  /** Video dài mà AI mới nghe phần đầu. */
  const partial = !busy && status === "done" && !!a?.segments?.length && (video.durationSec ?? 0) > FREE_SEC + 30 && a.segments.at(-1)!.e <= FREE_SEC + 1;
  return (
    <div className={s.ai}>
      <p className={s.aiHead}>AI đọc video</p>
      <p className={s.aiLine}>
        {status === "running" && <Spinner size={12} inline />}
        {label}
      </p>
      {(msg || (status === "failed" && a?.error)) && <p className={s.aiErr}>{msg ?? a?.error}</p>}
      {status === "done" && a?.error && <p className={s.faint}>{a.error}</p>}
      {partial && (
        <p className={s.faint}>{freePlan ? <>{`AI mới nghe ${FREE_SEC / 60} phút đầu.`} <Link href="/upgrade">Nâng cấp để nghe hết video</Link></> : `AI mới nghe ${FREE_SEC / 60} phút đầu. Bấm Phân tích lại để nghe hết video.`}</p>
      )}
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
      <button className={s.textBtnSmall} onClick={() => setSubs(true)} disabled={busy}>Tạo phụ đề</button>
      {subs && <SubtitleEditor video={video} onClose={() => setSubs(false)} onChanged={onChanged} />}
      <button className={s.textBtnSmall} onClick={run} disabled={busy}>{status === "done" || status === "no_speech" ? "Phân tích lại" : "Phân tích bằng AI"}</button>
    </div>
  );
}
