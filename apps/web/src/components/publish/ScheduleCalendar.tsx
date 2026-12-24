"use client";

import { useEffect, useState } from "react";
import { DOW, DOW_EN, MONTH_EN, monthCells, quickTimes, to12h } from "@/lib/publish/schedule-cal";
import type { TimeKind } from "@/lib/publish/media-settings";
import { useLang } from "@/lib/i18n/store";
import { vnDay } from "@/lib/publish/types";
import { api } from "./api";
import s from "./publish.module.css";

const HABIT_DAYS = 90;

/** Lịch chọn ngày + giờ đăng. value/onChange dùng dạng "yyyy-mm-ddThh:mm" (giờ VN) như ô datetime-local. `marked` = các ngày đã có bài của video này. `kind` = loại nội dung, để lấy giờ ưa thích đã đặt ở trang Cài đặt. */
export function ScheduleCalendar({ value, onChange, marked, kind }: { value: string; onChange: (v: string) => void; marked: Set<string>; kind: TimeKind }) {
  const en = useLang((x) => x.lang) === "en";
  const today = vnDay(Date.now());
  const day = value.slice(0, 10) || today;
  const hhmm = value.slice(11, 16) || "19:30";
  const [view, setView] = useState(() => ({ y: +day.slice(0, 4), m: +day.slice(5, 7) - 1 }));
  const [quick, setQuick] = useState(() => quickTimes([]));
  const [favorite, setFavorite] = useState<string[]>([]);
  useEffect(() => {
    api.settings().then((r) => setFavorite(r.settings.times[kind])).catch(() => {});
  }, [kind]);
  useEffect(() => {
    // Lỗi tải thì giữ giờ mặc định.
    api.posts({ from: new Date(Date.now() - HABIT_DAYS * 86_400_000).toISOString() }).then((r) => setQuick(quickTimes(r.posts))).catch(() => {});
  }, []);
  const step = (n: number) => setView(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (m + n + 12) % 12 }));
  return (
    <div className={s.cal}>
      <div className={s.calHead}>
        <span className={s.label}>{en ? `${MONTH_EN[view.m]} ${view.y}` : `Tháng ${view.m + 1}/${view.y}`}</span>
        <span className={s.spacer} />
        <button type="button" className={s.calNav} onClick={() => step(-1)} aria-label="Tháng trước">‹</button>
        <button type="button" className={s.calNav} onClick={() => step(1)} aria-label="Tháng sau">›</button>
      </div>
      <div className={s.calGrid}>
        {(en ? DOW_EN : DOW).map((w) => <b key={w}>{w}</b>)}
        {monthCells(view.y, view.m).map((d, i) =>
          d ? (
            <button key={d} type="button" className={s.calDay} data-sel={d === day} data-mark={marked.has(d)} data-today={d === today} disabled={d < today} onClick={() => onChange(`${d}T${hhmm}`)}>
              {+d.slice(8)}
            </button>
          ) : <span key={`e${i}`} />,
        )}
      </div>
      <span className={s.label} style={{ marginTop: 12 }}>{favorite.length ? "Giờ ưa thích của bạn" : quick.learned ? "Giờ bạn hay đăng" : "Giờ nhanh"}</span>
      <div className={s.calQuick}>
        {(favorite.length ? favorite : quick.times).map((q) => (
          <button key={q} type="button" className={s.calSlot} data-sel={q === hhmm} onClick={() => onChange(`${day}T${q}`)}>{to12h(q)}</button>
        ))}
      </div>
    </div>
  );
}
