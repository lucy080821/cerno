"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { TAG_COLORS, defaultTagColorIndex, fold, tagColor, tagCounts, type TagColorValue } from "@/lib/publish/library";
import { setTagColor, useTagColor, useTagColorStore } from "@/lib/publish/tag-colors";
import type { VideoItem } from "@/lib/publish/types";
import { useLibraryStore } from "./library-store";
import s from "./library.module.css";

const MAX_TAGS = 20;
const clean = (x: string) => x.trim().replace(/^#+/, "").slice(0, 40);

/** Hàng ô màu để chọn màu thẻ, cộng một ô "màu khác" mở bộ chọn màu bất kỳ của trình duyệt. */
export function Swatches({ value, onPick }: { value: TagColorValue; onPick: (v: TagColorValue) => void }) {
  const custom = typeof value === "string" ? value : null;
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className={s.swatches} role="radiogroup" aria-label="Màu thẻ">
      {TAG_COLORS.map((c, i) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`Màu ${i + 1}`}
          className={s.swatch}
          style={{ "--c": c } as CSSProperties}
          onClick={() => onPick(i)}
        />
      ))}
      <label className={`${s.swatch} ${s.swatchCustom}`} title="Màu khác" aria-checked={!!custom} role="radio" style={{ "--c": draft ?? custom ?? "#ffffff" } as CSSProperties}>
        <input
          type="color"
          value={draft ?? custom ?? "#3b82f6"}
          aria-label="Màu khác"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => { if (draft) { onPick(draft); setDraft(null); } }}
        />
        {!custom && !draft && <span aria-hidden>+</span>}
      </label>
      {draft && <button type="button" className={s.swatchOk} onClick={() => { onPick(draft); setDraft(null); }}>Dùng màu này</button>}
    </div>
  );
}

/**
 * Thẻ của một video ở bảng chi tiết: chip có chấm màu (bấm để đổi màu), nút "+ Thêm thẻ" mở hộp chọn
 * gồm các thẻ đã tạo trong thư viện (bấm để gắn) và ô tạo thẻ mới kèm chọn màu.
 */
export function TagPicker({ video, onSave, onTag }: { video: VideoItem; onSave: (tags: string[]) => Promise<void>; onTag: (tag: string) => void }) {
  const color = useTagColor();
  const map = useTagColorStore((st) => st.map);
  const all = useLibraryStore((st) => st.videos);
  const [open, setOpen] = useState(false);
  const [paint, setPaint] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pick, setPick] = useState<TagColorValue | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const existing = useMemo(() => tagCounts(all ?? []).filter((t) => !video.tags.includes(t.tag)), [all, video.tags]);
  const q = clean(name);
  const shown = q ? existing.filter((t) => fold(t.tag).includes(fold(q))) : existing;
  const exact = !!q && (video.tags.includes(q) || existing.some((t) => t.tag === q));
  const full = video.tags.length >= MAX_TAGS;

  useEffect(() => {
    if (!open && !paint) return;
    const down = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) {
        setOpen(false);
        setPaint(null);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        setPaint(null);
      }
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key, true);
    };
  }, [open, paint]);

  async function add(tag: string, colorIndex?: TagColorValue | null) {
    if (!tag || video.tags.includes(tag) || full || busy) return;
    setBusy(true);
    try {
      if (colorIndex !== undefined && colorIndex !== null) await setTagColor(tag, colorIndex);
      await onSave([...video.tags, tag]);
      setName("");
      setPick(null);
    } finally {
      setBusy(false);
    }
  }

  const newIndex = pick ?? (q ? map[q] ?? defaultTagColorIndex(q) : 0);

  return (
    <div className={s.tagBox} ref={box}>
      <div className={s.chips}>
        {video.tags.map((t) => (
          <span key={t} className={s.chip} style={{ "--c": color(t) } as CSSProperties}>
            <button className={s.chipDot} onClick={() => { setPaint(paint === t ? null : t); setOpen(false); }} aria-label="Đổi màu thẻ" title="Đổi màu thẻ" />
            <button className={s.chipLink} onClick={() => onTag(t)} title="Lọc theo thẻ này" data-i18n-skip>{t}</button>
            <button className={s.chipX} onClick={() => void onSave(video.tags.filter((x) => x !== t))} aria-label="Bỏ thẻ" title="Bỏ thẻ">×</button>
          </span>
        ))}
        <button className={s.addTag} aria-expanded={open} onClick={() => { setOpen(!open); setPaint(null); }}>+ Thêm thẻ</button>
      </div>

      {paint && (
        <div className={s.tagPop}>
          <div className={s.tagPopHead}>
            <span>Màu của thẻ</span> <strong data-i18n-skip>{paint}</strong>
          </div>
          <Swatches value={map[paint] ?? defaultTagColorIndex(paint)} onPick={(i) => void setTagColor(paint, i)} />
          <span className={s.tagHint}>Màu áp dụng cho thẻ này ở mọi video và ảnh.</span>
        </div>
      )}

      {open && (
        <div className={s.tagPop}>
          <input
            className={s.tagInput}
            autoFocus
            value={name}
            maxLength={40}
            placeholder="Tìm hoặc tạo thẻ mới"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !q) return;
              e.preventDefault();
              const hit = existing.find((t) => t.tag === q);
              void add(hit ? hit.tag : q, hit ? undefined : newIndex);
            }}
          />
          {full && <span className={s.tagHint}>Mỗi video tối đa 20 thẻ.</span>}

          <div className={s.tagPopHead}>Thẻ đã tạo</div>
          {shown.length ? (
            <div className={s.chips}>
              {shown.slice(0, 30).map((t) => (
                <button key={t.tag} className={s.chip} style={{ "--c": color(t.tag) } as CSSProperties} disabled={full || busy} onClick={() => void add(t.tag)} title="Gắn thẻ này">
                  <span data-i18n-skip>{t.tag}</span>
                  <span className={s.chipCount} data-i18n-skip>{t.count}</span>
                </button>
              ))}
            </div>
          ) : (
            <span className={s.tagHint}>{existing.length ? "Không có thẻ nào khớp." : "Chưa có thẻ nào khác trong thư viện."}</span>
          )}

          {q && !exact && (
            <>
              <div className={s.tagPopHead}>Tạo thẻ mới</div>
              <div className={s.tagNew}>
                <span className={s.chip} style={{ "--c": tagColor(q, { [q]: newIndex }) } as CSSProperties} data-i18n-skip>{q}</span>
                <Swatches value={newIndex} onPick={setPick} />
                <button className={s.tagCreate} disabled={full || busy} onClick={() => void add(q, newIndex)}>Tạo và gắn thẻ</button>
              </div>
            </>
          )}
          {!q && <span className={s.tagHint}>Gõ tên để tạo thẻ mới và chọn màu cho nó.</span>}
        </div>
      )}
    </div>
  );
}
