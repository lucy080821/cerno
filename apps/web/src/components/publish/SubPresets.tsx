"use client";

import { SUB_PRESETS } from "@/lib/publish/subtitles";
import s from "./subtitles.module.css";

type Preset = (typeof SUB_PRESETS)[number];

/** Hàng mẫu phụ đề dựng sẵn, mỗi nút vẽ thử đúng màu của mẫu. */
export function SubPresets({ isOn, onPick, disabled }: { isOn: (p: Preset) => boolean; onPick: (p: Preset) => void; disabled?: boolean }) {
  return (
    <div className={s.presets}>
      {SUB_PRESETS.map((p) => (
        <button key={p.id} type="button" className={s.preset} aria-pressed={isOn(p)} disabled={disabled} onClick={() => onPick(p)}>
          <b aria-hidden data-i18n-skip data-box={p.style.box || undefined} style={{ color: p.style.color }}>Aa <i style={{ color: p.style.highlight ?? undefined }}>Bb</i></b>
          <span>{p.label}</span>
        </button>
      ))}
    </div>
  );
}
