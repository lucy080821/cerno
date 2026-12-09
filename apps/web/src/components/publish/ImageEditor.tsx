"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  ASPECTS,
  FILTERS,
  FILTER_LABEL,
  NO_ADJUST,
  TEXT_COLORS,
  centeredCrop,
  clampCrop,
  dragCrop,
  emptyEdit,
  isUntouched,
  moveText,
  newText,
  nextRotation,
  rotatedSize,
  type Adjust,
  type CropRect,
  type Handle,
  type ImageEdit,
  type TextLayer,
} from "@/lib/publish/image-edit";
import { FONT_STACK, loadBitmap, renderEdit } from "@/lib/publish/image-render";
import { fetchSavedImage, prepareImage } from "@/lib/publish/image-upload";
import type { VideoItem } from "@/lib/publish/types";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, replaceImage, uploadImage } from "./api";
import s from "./image-editor.module.css";

type Tab = "crop" | "adjust" | "filter" | "text";
type Bmp = Awaited<ReturnType<typeof loadBitmap>>;

const TABS: [Tab, string][] = [
  ["crop", "Cắt và xoay"],
  ["adjust", "Chỉnh màu"],
  ["filter", "Bộ lọc"],
  ["text", "Chèn chữ"],
];

const SLIDERS: [keyof Adjust, string][] = [
  ["brightness", "Độ sáng"],
  ["contrast", "Tương phản"],
  ["saturation", "Độ bão hoà"],
  ["warmth", "Nhiệt độ màu"],
];

/** Cạnh dài của bản xem trước (đủ nét trên màn hình, chỉnh màu vẫn mượt). */
const PREVIEW_SIDE = 1000;

/**
 * Trình sửa ảnh cơ bản ngay trên Cerno: cắt theo tỉ lệ, xoay 90°, lật, chỉnh màu, bộ lọc, chèn chữ (kéo để đặt vị trí).
 * Ảnh đã lưu: lưu đè hoặc lưu thành ảnh mới; ảnh mới chọn từ máy: tải lên sau khi sửa. Mọi thứ vẽ ở trình duyệt.
 */
export function ImageEditor({
  source,
  onClose,
  onSaved,
}: {
  source: { file: File } | { video: VideoItem };
  onClose: () => void;
  onSaved: (id: string) => Promise<void> | void;
}) {
  const dialog = useDialog();
  const [bmp, setBmp] = useState<Bmp | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<ImageEdit>(emptyEdit);
  const [tab, setTab] = useState<Tab>("crop");
  const [aspect, setAspect] = useState<number | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const saved = "video" in source ? source.video : null;
  const name = saved ? saved.title : source && "file" in source ? source.file.name.replace(/\.[^.]+$/, "") : "";

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const blob = "file" in source ? source.file : await fetchSavedImage(source.video.id);
        const b = await loadBitmap(blob);
        if (alive) setBmp(b);
      } catch (e) {
        if (alive) setLoadErr(e instanceof ApiError ? e.message : "Không đọc được ảnh.");
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rs = bmp ? rotatedSize(bmp.w, bmp.h, edit.rotate) : { w: 1, h: 1 };
  const imgAspect = rs.w / rs.h;
  const cropping = tab === "crop";

  // Vẽ bản xem trước (chế độ cắt: cả ảnh để kéo khung; chế độ chữ: chữ vẽ bằng HTML để kéo được).
  useEffect(() => {
    if (!bmp) return;
    const id = requestAnimationFrame(() => {
      const c = canvasRef.current;
      if (!c) return;
      const out = renderEdit(bmp.img, bmp.w, bmp.h, edit, { maxSide: PREVIEW_SIDE, ignoreCrop: cropping, noText: cropping || tab === "text" });
      c.width = out.width;
      c.height = out.height;
      c.getContext("2d")?.drawImage(out, 0, 0);
      setBox({ w: c.clientWidth, h: c.clientHeight });
    });
    return () => cancelAnimationFrame(id);
  }, [bmp, edit, cropping, tab]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBox({ w: c.clientWidth, h: c.clientHeight }));
    ro.observe(c);
    return () => ro.disconnect();
  }, [bmp]);

  // Ảnh thu nhỏ của các bộ lọc (tính lại khi đổi khung cắt/xoay/chỉnh màu).
  const filterThumbs = useMemo(() => {
    if (!bmp || tab !== "filter") return null;
    return Object.fromEntries(
      FILTERS.map((f) => [f, renderEdit(bmp.img, bmp.w, bmp.h, { ...edit, filter: f, texts: [] }, { maxSide: 140 }).toDataURL("image/jpeg", 0.7)]),
    ) as Record<string, string>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bmp, tab, edit.rotate, edit.flipH, edit.flipV, edit.crop, edit.adjust]);

  const patch = (p: Partial<ImageEdit>) => setEdit((e) => ({ ...e, ...p }));

  function rotate(dir: 1 | -1) {
    // Khung cắt tính theo ảnh đã xoay nên xoay thì bỏ khung (tỉ lệ đang chọn được áp lại).
    setEdit((e) => {
      const r = nextRotation(e.rotate, dir);
      const size = bmp ? rotatedSize(bmp.w, bmp.h, r) : { w: 1, h: 1 };
      return { ...e, rotate: r, crop: aspect ? centeredCrop(size.w, size.h, aspect) : null };
    });
  }

  function pickAspect(a: number | null) {
    setAspect(a);
    patch({ crop: a ? centeredCrop(rs.w, rs.h, a) : edit.crop });
  }

  /** Kéo khung cắt hoặc chữ: theo phần của khung xem trước. */
  function drag(e: ReactPointerEvent, onMove: (dx: number, dy: number) => void) {
    e.preventDefault();
    e.stopPropagation();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    let lx = e.clientX;
    let ly = e.clientY;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      onMove((ev.clientX - lx) / rect.width, (ev.clientY - ly) / rect.height);
      lx = ev.clientX;
      ly = ev.clientY;
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  }

  const crop: CropRect = edit.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const dragHandle = (h: Handle) => (e: ReactPointerEvent) =>
    drag(e, (dx, dy) => setEdit((x) => ({ ...x, crop: clampCrop(dragCrop(x.crop ?? { x: 0, y: 0, w: 1, h: 1 }, h, dx, dy, aspect, imgAspect)) })));

  const texts = edit.texts;
  const selected = texts.find((t) => t.id === sel) ?? null;
  const updText = (id: string, p: Partial<TextLayer>) => setEdit((e) => ({ ...e, texts: e.texts.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
  function addText() {
    const t = newText();
    setEdit((e) => ({ ...e, texts: [...e.texts, t].slice(-10) }));
    setSel(t.id);
  }

  async function save(mode: "new" | "replace") {
    if (!bmp) return;
    setErr(null);
    if (mode === "replace" && saved && saved.posts.some((p) => p.status === "scheduled" || p.status === "draft")) {
      const ok = await dialog.confirm({
        title: "Lưu đè ảnh này?",
        message: "Các bài nháp và bài đã lên lịch của ảnh này sẽ đăng bản đã sửa. Bài đã đăng không thay đổi.",
        confirmText: "Lưu đè",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const blob = "file" in source ? source.file : await fetchSavedImage(source.video.id);
      const img = await prepareImage(blob, edit);
      if (mode === "replace" && saved) {
        await replaceImage(saved.id, img);
        await onSaved(saved.id);
      } else {
        const id = await uploadImage(img, saved ? `${name} (đã sửa).jpg` : `${name}.jpg`);
        await onSaved(id);
      }
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Không lưu được ảnh.");
    } finally {
      setBusy(false);
    }
  }

  const untouched = isUntouched(edit);

  return (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Sửa ảnh" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={s.modal}>
        <div className={s.head}>
          <strong data-i18n-skip>{name || "Ảnh"}</strong>
          <span className={s.spacer} />
          <button className={s.ghost} onClick={() => { setEdit(emptyEdit()); setAspect(null); setSel(null); }} disabled={busy || untouched}>Đặt lại</button>
          <button className={s.close} onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </div>
        <div className={s.body}>
          <div className={s.stage} ref={stageRef} onPointerDown={() => tab === "text" && setSel(null)}>
            {loadErr ? (
              <p className={s.err}>{loadErr}</p>
            ) : !bmp ? (
              <Spinner />
            ) : (
              <div className={s.frame}>
                <canvas ref={canvasRef} className={s.canvas} />
                {cropping && (
                  <div className={s.cropLayer}>
                    <div
                      className={s.cropBox}
                      style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
                      onPointerDown={edit.crop ? dragHandle("move") : undefined}
                    >
                      {(["nw", "ne", "sw", "se"] as Handle[]).map((h) => (
                        <span key={h} className={s.handle} data-h={h} onPointerDown={(e) => {
                          if (!edit.crop) patch({ crop: { x: 0, y: 0, w: 1, h: 1 } });
                          dragHandle(h)(e);
                        }} />
                      ))}
                      <span className={s.grid} aria-hidden />
                    </div>
                  </div>
                )}
                {tab === "text" &&
                  texts.map((t) => (
                    <div
                      key={t.id}
                      className={s.text}
                      data-on={t.id === sel}
                      data-bg={t.bg}
                      data-i18n-skip
                      style={{
                        left: `${t.x * 100}%`,
                        top: `${t.y * 100}%`,
                        fontSize: Math.max(8, t.size * box.w),
                        color: t.color,
                        fontWeight: t.bold ? 700 : 500,
                        fontFamily: FONT_STACK,
                      }}
                      onPointerDown={(e) => {
                        setSel(t.id);
                        drag(e, (dx, dy) => setEdit((x) => ({ ...x, texts: x.texts.map((y) => (y.id === t.id ? moveText(y, y.x + dx, y.y + dy) : y)) })));
                      }}
                    >
                      {t.text || " "}
                    </div>
                  ))}
              </div>
            )}
          </div>
          <div className={s.side}>
            <div className={s.tabs} role="tablist">
              {TABS.map(([k, label]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>
              ))}
            </div>
            {tab === "crop" && (
              <div className={s.pane}>
                <span className={s.label}>Tỉ lệ khung</span>
                <div className={s.chips}>
                  {ASPECTS.map(([label, a]) => (
                    <button key={label} aria-pressed={aspect === a} onClick={() => pickAspect(a)}>{label}</button>
                  ))}
                </div>
                <span className={s.hint}>Kéo khung trên ảnh để chọn vùng giữ lại, kéo góc để đổi kích thước. 4:5 hợp với Facebook và LinkedIn, 9:16 hợp với TikTok.</span>
                <span className={s.label}>Xoay và lật</span>
                <div className={s.chips}>
                  <button onClick={() => rotate(-1)}>↺ Xoay trái</button>
                  <button onClick={() => rotate(1)}>↻ Xoay phải</button>
                  <button aria-pressed={edit.flipH} onClick={() => patch({ flipH: !edit.flipH })}>⇋ Lật ngang</button>
                  <button aria-pressed={edit.flipV} onClick={() => patch({ flipV: !edit.flipV })}>⇵ Lật dọc</button>
                </div>
                {edit.crop && <button className={s.link} onClick={() => { setAspect(null); patch({ crop: null }); }}>Bỏ cắt</button>}
              </div>
            )}
            {tab === "adjust" && (
              <div className={s.pane}>
                {SLIDERS.map(([k, label]) => (
                  <label key={k} className={s.slider}>
                    <span>
                      {label}
                      <b>{edit.adjust[k] > 0 ? `+${edit.adjust[k]}` : edit.adjust[k]}</b>
                    </span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={edit.adjust[k]}
                      onChange={(e) => patch({ adjust: { ...edit.adjust, [k]: Number(e.target.value) } })}
                      onDoubleClick={() => patch({ adjust: { ...edit.adjust, [k]: 0 } })}
                    />
                  </label>
                ))}
                <button className={s.link} onClick={() => patch({ adjust: { ...NO_ADJUST } })}>Đặt lại màu</button>
              </div>
            )}
            {tab === "filter" && (
              <div className={s.filters}>
                {FILTERS.map((f) => (
                  <button key={f} className={s.filter} aria-pressed={edit.filter === f} onClick={() => patch({ filter: f })}>
                    {filterThumbs ? <img src={filterThumbs[f]} alt="" /> : <span className={s.ph} />}
                    <span>{FILTER_LABEL[f]}</span>
                  </button>
                ))}
              </div>
            )}
            {tab === "text" && (
              <div className={s.pane}>
                <button className={s.btn} onClick={addText} disabled={texts.length >= 10}>+ Thêm chữ</button>
                {texts.length > 0 && !selected && <span className={s.hint}>Bấm vào chữ trên ảnh để sửa, kéo để đổi vị trí.</span>}
                {selected && (
                  <>
                    <textarea className={s.input} rows={3} maxLength={200} value={selected.text} onChange={(e) => updText(selected.id, { text: e.target.value })} aria-label="Nội dung chữ" />
                    <label className={s.slider}>
                      <span>Cỡ chữ</span>
                      <input type="range" min={2} max={20} step={0.5} value={selected.size * 100} onChange={(e) => updText(selected.id, { size: Number(e.target.value) / 100 })} />
                    </label>
                    <span className={s.label}>Màu chữ</span>
                    <div className={s.colors}>
                      {TEXT_COLORS.map((c) => (
                        <button key={c} className={s.color} style={{ background: c }} aria-pressed={selected.color === c} aria-label={c} onClick={() => updText(selected.id, { color: c })} />
                      ))}
                    </div>
                    <div className={s.chips}>
                      <button aria-pressed={selected.bold} onClick={() => updText(selected.id, { bold: !selected.bold })}>Chữ đậm</button>
                      <button aria-pressed={selected.bg} onClick={() => updText(selected.id, { bg: !selected.bg })}>Nền sau chữ</button>
                    </div>
                    <button className={s.danger} onClick={() => { setEdit((e) => ({ ...e, texts: e.texts.filter((t) => t.id !== selected.id) })); setSel(null); }}>Xoá chữ này</button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        {err && <div className={s.errBar} role="status">{err}</div>}
        <div className={s.foot}>
          <span className={s.hint}>{bmp ? `${rs.w} × ${rs.h}` : ""}</span>
          <span className={s.spacer} />
          <button className={s.ghost} onClick={onClose} disabled={busy}>Huỷ</button>
          {saved ? (
            <>
              <button className={s.btn} onClick={() => void save("new")} disabled={busy || !bmp || untouched}>Lưu thành ảnh mới</button>
              <button className={s.primary} onClick={() => void save("replace")} disabled={busy || !bmp || untouched}>{busy ? <><Spinner size={12} inline />Đang lưu…</> : "Lưu đè"}</button>
            </>
          ) : (
            <button className={s.primary} onClick={() => void save("new")} disabled={busy || !bmp}>{busy ? <><Spinner size={12} inline />Đang tải lên…</> : "Lưu vào thư viện"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
