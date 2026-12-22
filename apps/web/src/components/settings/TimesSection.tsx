"use client";

import { useState } from "react";
import { MAX_FAVORITE_TIMES, TIME_KINDS, type TimeKind } from "@/lib/publish/media-settings";
import { to12h } from "@/lib/publish/schedule-cal";
import type { SettingsData } from "./SettingsView";
import { useSave } from "./use-save";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

const KIND: Record<TimeKind, { label: string; hint: string }> = {
  long: { label: "Video dài", hint: "Video ngang hoặc dài hơn 3 phút" },
  short: { label: "Video ngắn", hint: "Shorts, Reels, TikTok" },
  image: { label: "Ảnh / bài viết", hint: "Bài ảnh, nhiều ảnh, Story ảnh" },
};

/** Giờ đăng ưa thích theo loại nội dung: hiện thành nút giờ nhanh ở màn soạn bài. Thêm/xoá là lưu ngay. */
export function TimesSection({ settings, onSaved }: SettingsData) {
  const { busy, msg, save } = useSave(onSaved);
  const [draft, setDraft] = useState<Record<TimeKind, string>>({ long: "", short: "", image: "" });
  const set = (k: TimeKind, times: string[]) => save({ times: { ...settings.times, [k]: times } });
  return (
    <section className={p.panel}>
      <p className={s.lead}>Các giờ này hiện thành nút chọn nhanh khi bạn hẹn giờ một bài cùng loại, tối đa 4 giờ mỗi loại. Loại nào để trống thì Cerno tự gợi ý theo thói quen đăng của bạn.</p>
      {TIME_KINDS.map((k) => {
        const times = settings.times[k];
        const add = draft[k];
        return (
          <div key={k} className={s.line} role="group" aria-labelledby={`times-${k}`}>
            <div><b id={`times-${k}`}>{KIND[k].label}</b><small>{KIND[k].hint}</small></div>
            <div className={s.times}>
              {times.map((t) => (
                <span key={t} className={s.time}>
                  <span data-i18n-skip>{to12h(t)}</span>
                  <button type="button" disabled={busy} onClick={() => void set(k, times.filter((x) => x !== t))} aria-label={`Xoá giờ ${to12h(t)}`}>×</button>
                </span>
              ))}
              {times.length < MAX_FAVORITE_TIMES && (
                <form
                  className={p.row}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (add) void set(k, [...times, add]).then((ok) => ok && setDraft((d) => ({ ...d, [k]: "" })));
                  }}
                >
                  <input type="time" className={p.input} value={add} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} aria-label="Thêm giờ" />
                  <button className={p.btn} disabled={busy || !add || times.includes(add)}>Thêm giờ</button>
                </form>
              )}
            </div>
          </div>
        );
      })}
      {msg && <div className={`${p.notice} ${msg.tone === "ok" ? p.ok : p.err}`} role="status">{msg.text}</div>}
    </section>
  );
}
