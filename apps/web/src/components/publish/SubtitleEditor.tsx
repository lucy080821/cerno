"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Spinner } from "@/components/Spinner";
import { burnSubtitles, BurnError, QUALITY_LABEL, type BurnQuality } from "@/lib/publish/burn-in";
import { fetchSavedVideo } from "@/lib/publish/analyze-client";
import {
  activeLine,
  activeWord,
  DEFAULT_SUB_STYLE,
  fmtClock,
  lineChars,
  linesFromTranscript,
  normalizeLines,
  parseClock,
  styleMetrics,
  toSrt,
  canBurn,
  SUB_LANGS,
  type SubLang,
  wordStarts,
  wrapText,
  type SubLine,
  type SubStyle,
} from "@/lib/publish/subtitles";
import type { VideoItem } from "@/lib/publish/types";
import { ApiError, api, putSigned, type VideoDetail } from "./api";
import { useDialog } from "@/components/ui/DialogProvider";
import { showPlanLimit } from "@/lib/upgrade";
import { SubPresets } from "./SubPresets";
import s from "./subtitles.module.css";

const POSITIONS: [SubStyle["position"], string][] = [["top", "Trên"], ["middle", "Giữa"], ["bottom", "Dưới"]];
const SIZES: [SubStyle["size"], string][] = [["s", "Nhỏ"], ["m", "Vừa"], ["l", "Lớn"]];
const COLORS = ["#ffffff", "#ffe14d", "#7cf0e3", "#ff9bd0"];

interface Props {
  video: VideoItem;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

/** Chữ của một dòng, từ thứ `on` (đếm qua các hàng) tô màu `color`. */
function CueText({ rows, on, color }: { rows: string[]; on: number; color: string | null }) {
  if (on < 0 || !color) return <>{rows.join("\n")}</>;
  let i = 0;
  return <>{rows.map((r, y) => <span key={y}>{y > 0 && "\n"}{r.split(" ").map((t, x) => <span key={x} style={i++ === on ? { color } : undefined}>{x > 0 && " "}{t}</span>)}</span>)}</>;
}

/**
 * Chỉnh phụ đề (dòng chữ, thời gian, kiểu chữ) với bản xem trước ngay trên video, tải .srt, và IN phụ đề vào video bằng ffmpeg.wasm
 * ngay trong trình duyệt. Bản đã in là file riêng; video gốc giữ nguyên, từng bài chọn đăng bản nào ở màn soạn bài.
 */
export function SubtitleEditor({ video, onClose, onChanged }: Props) {
  const dialog = useDialog();
  const [detail, setDetail] = useState<VideoDetail | null>(null);
  const [lines, setLines] = useState<SubLine[]>([]);
  const [style, setStyle] = useState<SubStyle>(DEFAULT_SUB_STYLE);
  const [dirty, setDirty] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [now, setNow] = useState(0);
  const [shownH, setShownH] = useState(0);
  const [quality, setQuality] = useState<BurnQuality>("fast");
  const [busy, setBusy] = useState<null | "save" | "burn" | "translate">(null);
  const [to, setTo] = useState<SubLang>("en");
  /** Bản trước khi dịch (để quay về và để dịch sang tiếng khác từ bản gốc) + ngôn ngữ đang hiện. */
  const [translated, setTranslated] = useState<{ from: SubLine[]; lang: SubLang } | null>(null);
  const [stage, setStage] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const initRef = useRef(false);

  const reload = useCallback(async () => {
    const d = await api.videoUrl(video.id);
    setDetail(d);
    return d;
  }, [video.id]);

  useEffect(() => {
    let alive = true;
    reload()
      .then((d) => {
        if (!alive || initRef.current) return;
        initRef.current = true;
        if (d.subtitles) {
          setLines(d.subtitles.lines);
          setStyle(d.subtitles.style);
        } else {
          const w = video.width ?? 1080;
          const h = video.height ?? 1920;
          setLines(linesFromTranscript(d.analysis?.segments ?? [], lineChars(w, h), video.durationSec ?? undefined));
        }
      })
      .catch((e) => alive && setLoadErr(e instanceof ApiError ? e.message : "Không mở được video."));
    return () => {
      alive = false;
    };
  }, [reload, video.width, video.height, video.durationSec]);

  // Theo dõi chiều cao video đang hiển thị để co cỡ chữ xem trước cho khớp bản in.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const ro = new ResizeObserver(() => setShownH(v.clientHeight));
    ro.observe(v);
    return () => ro.disconnect();
  }, [detail?.url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const vw = dims?.w ?? video.width ?? 1080;
  const vh = dims?.h ?? video.height ?? 1920;
  const metrics = useMemo(() => styleMetrics(style, vw, vh), [style, vw, vh]);
  const scale = shownH && vh ? shownH / vh : 0;
  const current = activeLine(lines, now);
  const words = detail?.analysis?.words;
  const starts = useMemo(() => (current && style.highlight ? wordStarts(current, words ?? []) : null), [current, style.highlight, words]);

  // `timeupdate` chỉ báo ~4 lần/giây, quá thưa để thấy từng từ đổi màu: theo từng khung hình khi đang phát.
  useEffect(() => {
    if (!style.highlight) return;
    let id = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && !v.paused) setNow(v.currentTime);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [style.highlight]);

  const edit = (i: number, patch: Partial<SubLine>) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    setDirty(true);
  };
  const seek = (t: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = Math.max(0, t);
  };
  const addAfter = (i: number | null) => {
    setLines((ls) => {
      const prev = i === null ? null : ls[i];
      const s0 = prev ? prev.e : (videoRef.current?.currentTime ?? 0);
      const next: SubLine = { s: s0, e: s0 + 2, t: "Dòng mới" };
      const copy = [...ls];
      copy.splice(i === null ? copy.length : i + 1, 0, next);
      return copy;
    });
    setDirty(true);
  };
  const remove = (i: number) => {
    setLines((ls) => ls.filter((_, j) => j !== i));
    setDirty(true);
  };
  const rebuild = () => {
    const segs = detail?.analysis?.segments ?? [];
    setLines(linesFromTranscript(segs, metrics.chars, video.durationSec ?? undefined));
    setTranslated(null);
    setDirty(true);
  };

  const clean = () => normalizeLines(lines, video.durationSec ?? undefined);

  async function save(): Promise<SubLine[] | null> {
    const ls = clean();
    setBusy("save");
    setMsg(null);
    try {
      await api.saveSubtitles(video.id, { v: 1, lines: ls, style });
      setLines(ls);
      setDirty(false);
      return ls;
    } catch (e) {
      setMsg({ text: e instanceof ApiError ? e.message : "Không lưu được phụ đề.", tone: "err" });
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function onSave() {
    const ok = await save();
    if (ok) setMsg({ text: "Đã lưu phụ đề.", tone: "ok" });
  }

  async function translate() {
    const from = translated?.from ?? clean();
    if (!from.length) return;
    setBusy("translate");
    setMsg(null);
    try {
      const r = await api.translate(video.id, to, from.map((l) => l.t));
      setLines(from.map((l, i) => ({ ...l, t: r.lines[i] ?? l.t })));
      setTranslated({ from, lang: to });
      setDirty(true);
      setMsg({ text: "Đã dịch xong. Hãy đọc lại trước khi dùng; bấm Lưu phụ đề thì bản dịch thay bản đang lưu.", tone: "ok" });
    } catch (e) {
      if (e instanceof ApiError && e.body.code === "plan_limit") void showPlanLimit(dialog, e.message);
      else setMsg({ text: e instanceof ApiError ? e.message : "Chưa dịch được phụ đề, thử lại nhé.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }
  function untranslate() {
    if (!translated) return;
    setLines(translated.from);
    setTranslated(null);
    setDirty(true);
  }

  function downloadSrt() {
    const blob = new Blob(["﻿" + toSrt(clean(), metrics.chars)], { type: "application/x-subrip;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${video.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "phu-de"}${translated ? `.${translated.lang}` : ""}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async function burn() {
    if (clean().length === 0) {
      setMsg({ text: "Chưa có dòng phụ đề nào để in.", tone: "err" });
      return;
    }
    if (!canBurn(lines)) {
      setMsg({ text: "Chưa in được chữ Trung, Nhật, Hàn, Thái vào video. Hãy tải file .srt rồi thêm vào YouTube hoặc Facebook.", tone: "err" });
      return;
    }
    setMsg(null);
    const ls = await save();
    if (!ls) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy("burn");
    setPct(0);
    try {
      setStage("Đang tải video gốc…");
      const file = await fetchSavedVideo(video.id);
      const blob = await burnSubtitles({ file, width: vw, height: vh, lines: ls, style, words, quality, signal: ctrl.signal, onProgress: setPct, onStage: setStage });
      setStage("Đang lưu bản có phụ đề…");
      setPct(0);
      const { upload } = await api.subtitledUpload(video.id);
      await putSigned(upload, blob, setPct);
      await api.subtitledDone(video.id);
      await reload();
      await onChanged();
      setMsg({ text: "Đã in phụ đề. Khi soạn bài, bật \"Dùng bản có phụ đề\" để đăng bản này.", tone: "ok" });
    } catch (e) {
      if (!(e instanceof BurnError && ctrl.signal.aborted)) setMsg({ text: e instanceof BurnError || e instanceof ApiError ? e.message : "Không in được phụ đề.", tone: "err" });
    } finally {
      abortRef.current = null;
      setBusy(null);
      setPct(null);
      setStage("");
    }
  }

  async function removeBurned() {
    setBusy("save");
    try {
      await api.deleteSubtitled(video.id);
      await reload();
      await onChanged();
      setMsg({ text: "Đã xoá bản có phụ đề. Video gốc vẫn còn.", tone: "ok" });
    } catch (e) {
      setMsg({ text: e instanceof ApiError ? e.message : "Không xoá được.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  const noSource = !!detail && lines.length === 0 && (detail.analysis?.segments?.length ?? 0) === 0;
  const subtitled = detail?.subtitled ?? null;

  const body = (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Phụ đề" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={s.modal}>
        <div className={s.head}>
          <strong>Phụ đề tự động</strong>
          <span className={s.sub} data-i18n-skip>{video.title}</span>
          <button className={s.x} onClick={onClose} disabled={!!busy} aria-label="Đóng">×</button>
        </div>

        {loadErr ? (
          <div className={s.pad}><p className={s.err}>{loadErr}</p></div>
        ) : !detail ? (
          <div className={s.pad}><Spinner size={14} inline /> Đang mở…</div>
        ) : (
          <div className={s.body}>
            <div className={s.left}>
              <div className={s.stage}>
                {detail.url ? (
                  <video
                    ref={videoRef}
                    src={detail.url}
                    controls
                    playsInline
                    preload="metadata"
                    className={s.video}
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (v.videoWidth) setDims({ w: v.videoWidth, h: v.videoHeight });
                      setShownH(v.clientHeight);
                    }}
                    onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
                  />
                ) : (
                  <p className={s.err}>Không mở được video.</p>
                )}
                {current && scale > 0 && (
                  <div
                    className={s.cue}
                    style={{
                      justifyContent: style.position === "top" ? "flex-start" : style.position === "middle" ? "center" : "flex-end",
                      padding: `${metrics.marginV * scale}px ${metrics.marginH * scale}px`,
                    }}
                    aria-hidden
                  >
                    <span
                      className={style.box ? s.cueBox : s.cueText}
                      data-i18n-skip
                      style={{
                        fontSize: metrics.fontPx * scale,
                        color: style.color,
                        fontWeight: style.bold ? 700 : 400,
                        WebkitTextStroke: style.box ? undefined : `${Math.max(1, metrics.outlinePx * scale * 1.4)}px #000`,
                        paintOrder: "stroke fill",
                        padding: style.box ? `${metrics.outlinePx * scale * 0.5}px ${metrics.outlinePx * scale}px` : undefined,
                      }}
                    >
                      <CueText rows={wrapText(current.t, metrics.chars)} on={starts ? activeWord(starts, now) : -1} color={style.highlight} />
                    </span>
                  </div>
                )}
              </div>

              <div className={s.styles}>
                <div className={s.row}>
                  <span className={s.lab}>Mẫu</span>
                  <SubPresets isOn={(x) => Object.entries(x.style).every(([k, v]) => style[k as keyof SubStyle] === v)} onPick={(x) => { setStyle({ ...x.style, position: style.position }); setDirty(true); }} />
                </div>
                <div className={s.row}>
                  <span className={s.lab}>Vị trí</span>
                  <div className={s.seg}>
                    {POSITIONS.map(([v, l]) => (
                      <button key={v} type="button" aria-pressed={style.position === v} onClick={() => { setStyle({ ...style, position: v }); setDirty(true); }}>{l}</button>
                    ))}
                  </div>
                </div>
                <div className={s.row}>
                  <span className={s.lab}>Cỡ chữ</span>
                  <div className={s.seg}>
                    {SIZES.map(([v, l]) => (
                      <button key={v} type="button" aria-pressed={style.size === v} onClick={() => { setStyle({ ...style, size: v }); setDirty(true); }}>{l}</button>
                    ))}
                  </div>
                </div>
                <div className={s.row}>
                  <span className={s.lab}>Màu chữ</span>
                  <div className={s.swatches}>
                    {COLORS.map((c) => (
                      <button key={c} type="button" className={s.swatch} aria-pressed={style.color === c} aria-label={c} style={{ background: c }} onClick={() => { setStyle({ ...style, color: c }); setDirty(true); }} />
                    ))}
                  </div>
                </div>
                <div className={s.row}>
                  <span className={s.lab}>Từ đang nói</span>
                  <div className={s.swatches}>
                    <button type="button" className={s.linkBtn} aria-pressed={!style.highlight} onClick={() => { setStyle({ ...style, highlight: null }); setDirty(true); }}>Không đổi màu</button>
                    {COLORS.filter((c) => c !== style.color).map((c) => (
                      <button key={c} type="button" className={s.swatch} aria-pressed={style.highlight === c} aria-label={c} style={{ background: c }} onClick={() => { setStyle({ ...style, highlight: c }); setDirty(true); }} />
                    ))}
                  </div>
                </div>
                <div className={s.row}>
                  <label className={s.check}><input type="checkbox" checked={style.bold} onChange={(e) => { setStyle({ ...style, bold: e.target.checked }); setDirty(true); }} /> Chữ đậm</label>
                  <label className={s.check}><input type="checkbox" checked={style.box} onChange={(e) => { setStyle({ ...style, box: e.target.checked }); setDirty(true); }} /> Nền mờ sau chữ</label>
                </div>
              </div>
            </div>

            <div className={s.right}>
              <div className={s.listHead}>
                <strong>{lines.length} dòng</strong>
                <span className={s.hint}>Bấm vào dòng để tua tới đó. Chữ được tự xuống dòng khi in.</span>
                {(detail.analysis?.segments?.length ?? 0) > 0 && (
                  <button className={s.linkBtn} onClick={rebuild} disabled={!!busy}>Dựng lại từ lời thoại</button>
                )}
              </div>
              {noSource && <p className={s.warn}>Video này chưa có lời thoại. Hãy bấm "Phân tích bằng AI" ở màn chi tiết video, hoặc thêm dòng bằng tay.</p>}
              {lines.length > 0 && (
                <div className={s.translate}>
                  <label className={s.qual}>
                    <span>Dịch sang</span>
                    <select value={to} onChange={(e) => setTo(e.target.value as SubLang)} disabled={!!busy}>
                      {(Object.keys(SUB_LANGS) as SubLang[]).map((l) => <option key={l} value={l}>{SUB_LANGS[l]}</option>)}
                    </select>
                  </label>
                  {translated && <button className={s.btn} onClick={untranslate} disabled={!!busy}>Về bản gốc</button>}
                  <button className={s.btn} onClick={() => void translate()} disabled={!!busy}>{busy === "translate" ? <><Spinner size={12} inline /> Đang dịch…</> : "Dịch phụ đề"}</button>
                </div>
              )}
              <div className={s.list}>
                {lines.map((l, i) => (
                  <div key={i} className={`${s.line} ${current === l || (current && current.s === l.s && current.t === l.t) ? s.lineOn : ""}`}>
                    <div className={s.times}>
                      <input className={s.time} defaultValue={fmtClock(l.s)} key={`s${i}-${l.s}`} aria-label="Bắt đầu" onBlur={(e) => { const v = parseClock(e.target.value); if (v === null) e.target.value = fmtClock(l.s); else edit(i, { s: v }); }} onFocus={() => seek(l.s)} />
                      <span>→</span>
                      <input className={s.time} defaultValue={fmtClock(l.e)} key={`e${i}-${l.e}`} aria-label="Kết thúc" onBlur={(e) => { const v = parseClock(e.target.value); if (v === null) e.target.value = fmtClock(l.e); else edit(i, { e: v }); }} />
                      <button className={s.mini} title="Đặt giờ bắt đầu = vị trí đang phát" onClick={() => edit(i, { s: videoRef.current?.currentTime ?? l.s })}>⇤</button>
                      <button className={s.mini} title="Đặt giờ kết thúc = vị trí đang phát" onClick={() => edit(i, { e: videoRef.current?.currentTime ?? l.e })}>⇥</button>
                    </div>
                    <textarea className={s.text} rows={2} value={l.t} maxLength={200} onChange={(e) => edit(i, { t: e.target.value })} onFocus={() => seek(l.s)} />
                    <div className={s.acts}>
                      <button className={s.mini} onClick={() => addAfter(i)} title="Thêm dòng sau">＋</button>
                      <button className={s.mini} onClick={() => remove(i)} title="Xoá dòng">🗑</button>
                    </div>
                  </div>
                ))}
                <button className={s.addLine} onClick={() => addAfter(lines.length ? lines.length - 1 : null)} disabled={!!busy}>+ Thêm dòng</button>
              </div>
            </div>
          </div>
        )}

        {detail && (
          <div className={s.foot}>
            {busy === "burn" ? (
              <div className={s.progress}>
                <div className={s.progressTop}>
                  <Spinner size={13} inline />
                  <span>{stage}</span>
                  <button className={s.linkBtn} onClick={() => abortRef.current?.abort()}>Hủy</button>
                </div>
                {pct !== null && <div className={s.bar}><span style={{ width: `${pct}%` }} /></div>}
              </div>
            ) : (
              <>
                {msg && <p className={msg.tone === "ok" ? s.ok : s.err}>{msg.text}</p>}
                {subtitled && (
                  <p className={s.burned}>
                    Đã có bản in phụ đề ({(subtitled.size / 1024 / 1024).toFixed(1)} MB).{" "}
                    {subtitled.url && <a href={subtitled.url} target="_blank" rel="noreferrer">Xem</a>}{" "}
                    <button className={s.linkBtn} onClick={removeBurned}>Xoá bản này</button>
                    {dirty && <span className={s.hint}> Bạn đã sửa phụ đề: in lại để bản này cập nhật.</span>}
                  </p>
                )}
                <div className={s.btns}>
                  <label className={s.qual}>
                    <span>Chất lượng in</span>
                    <select value={quality} onChange={(e) => setQuality(e.target.value as BurnQuality)}>
                      {(Object.keys(QUALITY_LABEL) as BurnQuality[]).map((q) => <option key={q} value={q}>{QUALITY_LABEL[q]}</option>)}
                    </select>
                  </label>
                  <button className={s.btn} onClick={downloadSrt} disabled={lines.length === 0}>Tải .srt</button>
                  <button className={s.btn} onClick={onSave} disabled={!!busy || !dirty}>{busy === "save" ? "Đang lưu…" : dirty ? "Lưu phụ đề" : "Đã lưu"}</button>
                  <button className={`${s.btn} ${s.primary}`} onClick={burn} disabled={!!busy || lines.length === 0}>In phụ đề vào video</button>
                </div>
                <p className={s.hint}>In phụ đề chạy ngay trên máy bạn nên có thể mất vài phút với video dài; hãy giữ tab mở. Video gốc không bị thay đổi.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(body, document.body);
}
