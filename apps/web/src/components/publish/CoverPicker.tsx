"use client";

import { useEffect, useRef, useState } from "react";
import { COVER_MAX_BYTES, type PostCover } from "@/lib/publish/types";
import { Spinner } from "@/components/Spinner";
import { ApiError, api, imageFileToJpeg, putSigned, toJpeg } from "./api";
import s from "./publish.module.css";

export type CoverMode = "auto" | "frame" | "image";

const fmt = (ms: number) => {
  const t = Math.round(ms / 100) / 10;
  const m = Math.floor(t / 60);
  const sec = (t - m * 60).toFixed(1).padStart(4, "0");
  return `${m}:${sec}`;
};

/**
 * Chọn ảnh bìa cho bài đăng (dùng chung 3 nền tảng): để nền tảng tự chọn, lấy một khung hình trong video, hoặc tải ảnh lên.
 * Ảnh (khung hình chụp lại hoặc ảnh tải lên) được nén JPEG ≤ 2 MB và tải lên ngay; bài chỉ dùng nó khi người dùng lưu.
 * TikTok chỉ nhận khung hình (`timeMs`), YouTube/Facebook nhận ảnh (`path`).
 */
export function CoverPicker({
  videoId,
  videoUrl,
  durationSec,
  ratio = 9 / 16,
  value,
  onChange,
  disabled,
}: {
  videoId: string;
  videoUrl: string | null;
  durationSec: number | null;
  /** Tỉ lệ rộng / cao của video (khung chọn khung hình và ảnh bìa theo đúng tỉ lệ này). */
  ratio?: number;
  value: PostCover | null;
  onChange: (c: PostCover | null) => void;
  disabled?: boolean;
}) {
  const [mode, setMode] = useState<CoverMode>(value?.path && value.timeMs === undefined ? "image" : value ? "frame" : "auto");
  const [preview, setPreview] = useState<string | null>(null);
  const [t, setT] = useState(value?.timeMs ?? 1000);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const frameRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const maxMs = Math.max(0, Math.floor((durationSec ?? 0) * 1000) - 100);

  // Ảnh bìa đã lưu ở bài cũ: lấy link xem.
  const path = value?.path;
  useEffect(() => {
    if (!path) return;
    let live = true;
    api
      .coverUrl(path)
      .then((r) => live && setPreview((p) => (p?.startsWith("blob:") ? p : r.url)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path]);

  useEffect(() => {
    if (value?.timeMs !== undefined) setT(value.timeMs);
  }, [value?.timeMs]);

  // Kéo thanh thời gian: tua khung xem trước.
  useEffect(() => {
    const v = frameRef.current;
    if (v && mode === "frame" && Number.isFinite(t)) v.currentTime = t / 1000;
  }, [t, mode, videoUrl]);

  async function upload(blob: Blob): Promise<string> {
    const r = await api.coverUpload(videoId, blob.size);
    await putSigned(r.upload, new File([blob], "cover.jpg", { type: "image/jpeg" }));
    return r.path;
  }

  async function useFrame() {
    setErr(null);
    setWarn(null);
    setBusy(true);
    try {
      const v = frameRef.current;
      let blob: Blob | null = null;
      try {
        if (v && v.videoWidth) blob = await toJpeg(v, v.videoWidth, v.videoHeight, COVER_MAX_BYTES);
      } catch {
        blob = null;
      }
      if (!blob) {
        // Không chụp được khung hình (trình duyệt chặn đọc video khác nguồn): vẫn dùng được cho TikTok.
        onChange({ timeMs: t });
        setPreview(null);
        setWarn("Không chụp được khung hình trong trình duyệt này: chỉ TikTok dùng khung hình đã chọn, YouTube và Facebook tự chọn ảnh bìa.");
        return;
      }
      const p = await upload(blob);
      setPreview(URL.createObjectURL(blob));
      onChange({ path: p, timeMs: t });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Không lưu được ảnh bìa.");
    } finally {
      setBusy(false);
    }
  }

  async function pickImage(file: File) {
    setErr(null);
    setWarn(null);
    if (file.size > 20 * 1024 * 1024) {
      setErr("Ảnh lớn hơn 20 MB.");
      return;
    }
    setBusy(true);
    try {
      const blob = await imageFileToJpeg(file, COVER_MAX_BYTES);
      const p = await upload(blob);
      setPreview(URL.createObjectURL(blob));
      onChange({ path: p });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Không lưu được ảnh bìa.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function switchMode(m: CoverMode) {
    setMode(m);
    setErr(null);
    setWarn(null);
    if (m === "auto") {
      onChange(null);
      setPreview(null);
    }
  }

  return (
    <div className={s.cover}>
      <span className={s.label}>Ảnh bìa (thumbnail)</span>
      <div className={s.chips} role="radiogroup" aria-label="Ảnh bìa">
        {(
          [
            ["auto", "Tự động"],
            ["frame", "Chọn khung hình"],
            ["image", "Tải ảnh lên"],
          ] as [CoverMode, string][]
        ).map(([m, label]) => (
          <button key={m} type="button" role="radio" className={s.chip} aria-pressed={mode === m} aria-checked={mode === m} disabled={disabled || busy} onClick={() => switchMode(m)}>
            {label}
          </button>
        ))}
      </div>

      {mode === "auto" && <span className={`${s.small} ${s.muted}`}>Mỗi nền tảng tự chọn ảnh bìa từ video.</span>}

      {mode === "frame" && (
        <>
          {videoUrl ? (
            <video ref={frameRef} className={s.coverFrame} style={{ aspectRatio: ratio }} src={videoUrl} crossOrigin="anonymous" muted playsInline preload="auto" />
          ) : (
            <div className={`${s.coverFrame} ${s.thumbEmpty}`} style={{ aspectRatio: ratio }}>▶</div>
          )}
          <input
            className={s.range}
            type="range"
            min={0}
            max={maxMs || 60_000}
            step={100}
            value={Math.min(t, maxMs || 60_000)}
            disabled={disabled || busy}
            onChange={(e) => setT(Number(e.target.value))}
            aria-label="Thời điểm khung hình"
          />
          <div className={s.row}>
            <span className={`${s.small} ${s.muted}`}>Khung hình ở {fmt(t)}</span>
            <span className={s.spacer} />
            <button type="button" className={s.btn} onClick={useFrame} disabled={disabled || busy || !videoUrl}>
              {busy ? <><Spinner size={12} inline />Đang lưu…</> : "Dùng khung hình này"}
            </button>
          </div>
        </>
      )}

      {mode === "image" && (
        <div className={s.row}>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && pickImage(e.target.files[0])} />
          <button type="button" className={s.btn} onClick={() => fileRef.current?.click()} disabled={disabled || busy}>
            {busy ? <><Spinner size={12} inline />Đang tải…</> : value?.path ? "Chọn ảnh khác" : "Chọn ảnh từ máy"}
          </button>
          <span className={`${s.small} ${s.muted}`}>JPG, PNG hoặc WebP. Nên dùng ảnh dọc 1080×1920.</span>
        </div>
      )}

      {mode !== "auto" && value && (
        <div className={s.coverRow}>
          {preview ? <img className={s.coverImg} style={{ aspectRatio: ratio, width: ratio > 1 ? 128 : 72 }} src={preview} alt="Ảnh bìa đã chọn" /> : <div className={`${s.coverImg} ${s.thumbEmpty}`} style={{ aspectRatio: ratio, width: ratio > 1 ? 128 : 72 }}>▶</div>}
          <div className={s.form} style={{ gap: 4 }}>
            <span className={s.small}>
              <strong>Đã chọn ảnh bìa</strong>
              {value.timeMs !== undefined && <> · khung hình {fmt(value.timeMs)}</>}
            </span>
            <span className={`${s.small} ${s.muted}`}>
              {value.timeMs !== undefined
                ? "YouTube và Facebook dùng ảnh này, TikTok dùng đúng khung hình này."
                : "YouTube và Facebook dùng ảnh này. TikTok không nhận ảnh tải lên, sẽ dùng khung hình ở giây đầu tiên."}
            </span>
            <button type="button" className={s.link} onClick={() => switchMode("auto")} disabled={disabled || busy}>
              Bỏ ảnh bìa
            </button>
          </div>
        </div>
      )}

      {mode !== "auto" && (
        <span className={`${s.small} ${s.muted}`}>
          YouTube chỉ cho ảnh bìa tuỳ chỉnh khi kênh đã xác minh số điện thoại. Ảnh bìa được đặt sau khi video tải lên xong.
        </span>
      )}
      {warn && <div className={`${s.notice} ${s.warn}`}>{warn}</div>}
      {err && <div className={`${s.notice} ${s.err}`}>{err}</div>}
    </div>
  );
}
