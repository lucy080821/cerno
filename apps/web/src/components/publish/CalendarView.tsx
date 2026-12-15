"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLATFORM_LABEL, PLATFORM_NAME, VISIBLE_PLATFORMS, STATUS_LABEL, isPlatformScheduled, isoToVnLocal, postStatusLabel, vnDay, vnLocalToIso, type Platform, type PostItem } from "@/lib/publish/types";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, api } from "./api";
import { useLang } from "@/lib/i18n/store";
import c from "./calendar.module.css";
import { PlatformIcon } from "./PlatformIcon";

const MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const DOW_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const PLATFORMS: Platform[] = VISIBLE_PLATFORMS;
/** Tên nền tảng là tên riêng nên không dịch. */
const NAME: Record<Platform, string> = PLATFORM_NAME;

/** Chiều cao một giờ và của một khối bài (px) ở chế độ tuần. */
const HOUR_H = 60;
const EVENT_H = 54;

/** Các ngày (yyyy-mm-dd, giờ VN) hiển thị: cả tuần chứa `anchor`, hoặc 6 tuần phủ tháng của `anchor`. Tuần bắt đầu thứ Hai. */
export function calendarDays(anchor: string, mode: "week" | "month"): string[] {
  const [y, m, d] = anchor.split("-").map(Number) as [number, number, number];
  const start = mode === "week" ? Date.UTC(y, m - 1, d) : Date.UTC(y, m - 1, 1);
  const dow = (new Date(start).getUTCDay() + 6) % 7;
  const first = start - dow * 86400_000;
  return Array.from({ length: mode === "week" ? 7 : 42 }, (_, i) => new Date(first + i * 86400_000).toISOString().slice(0, 10));
}

const shift = (day: string, mode: "week" | "month", dir: number) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const t = mode === "week" ? Date.UTC(y, m - 1, d + 7 * dir) : Date.UTC(y, m - 1 + dir, 1);
  return new Date(t).toISOString().slice(0, 10);
};

/** Thứ trong tuần (0 = thứ Hai) của một ngày yyyy-mm-dd. */
const weekdayIndex = (day: string) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};

/**
 * Xếp các khối bài trong một ngày của lưới giờ: các khối chồng lên nhau (cách nhau chưa tới `height` px) chia đều chiều ngang
 * thành các làn. `tops` đã sắp tăng dần; trả về làn của từng khối và số làn của cụm chứa nó.
 */
export function layoutLanes(tops: number[], height: number): Array<{ lane: number; lanes: number }> {
  const out = tops.map(() => ({ lane: 0, lanes: 1 }));
  let laneEnds: number[] = [];
  let start = 0;
  let clusterEnd = -Infinity;
  const flush = (to: number) => {
    for (let i = start; i < to; i++) out[i]!.lanes = laneEnds.length;
  };
  tops.forEach((top, i) => {
    if (top >= clusterEnd) {
      flush(i);
      start = i;
      laneEnds = [];
    }
    let lane = laneEnds.findIndex((e) => e <= top);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = top + height;
    out[i]!.lane = lane;
    clusterEnd = Math.max(clusterEnd, top + height);
  });
  flush(tops.length);
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");
const timeOf = (p: PostItem) => isoToVnLocal(p.status === "published" && p.publishedAt ? p.publishedAt : p.scheduledAt!).slice(11);
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Lịch tuần/tháng: mỗi khối là một bài theo nền tảng; kéo thả bài đang hẹn giờ sang ngày khác (giữ nguyên giờ) để đổi lịch. */
export function CalendarView({ version, onOpen }: { version: number; onOpen: (videoId: string) => void }) {
  const lang = useLang((st) => st.lang);
  const dialog = useDialog();
  const today = vnDay(Date.now());
  const [mode, setMode] = useState<"week" | "month">("month");
  const [anchor, setAnchor] = useState(today);
  const [posts, setPosts] = useState<PostItem[] | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [platform, setPlatform] = useState<Platform | "all">("all");
  const [showDone, setShowDone] = useState(true);
  const days = useMemo(() => calendarDays(anchor, mode), [anchor, mode]);
  const weekRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const from = vnLocalToIso(`${days[0]}T00:00`)!;
      const to = vnLocalToIso(`${days[days.length - 1]}T23:59`)!;
      setPosts((await api.posts({ from, to })).posts);
    } catch {
      setPosts([]);
    }
  }, [days]);
  useEffect(() => void load(), [load, version]);

  const byDay = useMemo(() => {
    const m = new Map<string, PostItem[]>();
    for (const p of posts ?? []) {
      const at = p.status === "published" && p.publishedAt ? p.publishedAt : p.scheduledAt;
      if (!at || p.status === "canceled") continue;
      if (platform !== "all" && p.platform !== platform) continue;
      if (!showDone && p.status === "published") continue;
      const k = vnDay(at);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    for (const list of m.values()) list.sort((a, b) => timeOf(a).localeCompare(timeOf(b)));
    return m;
  }, [posts, platform, showDone]);

  // Khoảng giờ của lưới tuần: mặc định 7h–22h, mở rộng nếu có bài ngoài khoảng đó.
  const [from, to] = useMemo(() => {
    let lo = 7;
    let hi = 22;
    for (const day of days) {
      for (const p of byDay.get(day) ?? []) {
        const h = Math.floor(minutesOf(timeOf(p)) / 60);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h + 1);
      }
    }
    return [lo, Math.min(24, hi + 1)] as const;
  }, [byDay, days]);

  // Mở tuần: cuộn tới giờ hiện tại (nếu hôm nay nằm trong tuần) hoặc 8h.
  useEffect(() => {
    if (mode !== "week" || !weekRef.current) return;
    const nowMin = minutesOf(isoToVnLocal(Date.now()).slice(11));
    const focus = days.includes(today) ? nowMin / 60 : 8;
    weekRef.current.scrollTop = Math.max(0, (focus - from - 1) * HOUR_H);
  }, [mode, days, today, from]);

  /** `minutes` (chỉ ở lưới tuần): thả vào đúng giờ trong ngày, làm tròn 15 phút; không có thì giữ nguyên giờ cũ. */
  async function drop(day: string, id: string, minutes?: number) {
    const p = posts?.find((x) => x.id === id);
    if (!p?.scheduledAt || p.status !== "scheduled") return;
    const old = isoToVnLocal(p.scheduledAt).slice(11);
    const time = minutes === undefined ? old : `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    const at = vnLocalToIso(`${day}T${time}`);
    if (!at || (vnDay(p.scheduledAt) === day && time === old.slice(0, 5))) return;
    try {
      await api.reschedule(id, at);
      await load();
    } catch (e) {
      await dialog.alert({ title: "Không đổi được giờ", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  const dropProps = (day: string, timed = false) => ({
    "data-over": over === day,
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(day);
    },
    onDragLeave: () => setOver((o) => (o === day ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(null);
      let minutes: number | undefined;
      if (timed) {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const raw = from * 60 + ((e.clientY - r.top) / HOUR_H) * 60;
        minutes = Math.max(0, Math.min(24 * 60 - 15, Math.round(raw / 15) * 15));
      }
      void drop(day, e.dataTransfer.getData("text/post-id"), minutes);
    },
  });

  const eventProps = (p: PostItem) => ({
    "data-p": p.platform,
    "data-s": p.status,
    draggable: p.status === "scheduled",
    role: "button" as const,
    tabIndex: 0,
    onDragStart: (e: React.DragEvent) => e.dataTransfer.setData("text/post-id", p.id),
    onClick: () => onOpen(p.videoId),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onOpen(p.videoId);
      }
    },
    title: `${PLATFORM_LABEL[p.platform]} · ${postStatusLabel(p)} · ${p.videoTitle}`,
  });

  const month = anchor.slice(0, 7);
  const [ay, am, ad] = anchor.split("-");
  const en = lang === "en";
  const md = (day: string) => (en ? `${MONTH_EN[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}` : `${day.slice(8)}/${day.slice(5, 7)}`);
  const range = mode === "month" ? (en ? `${MONTH_EN[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}` : `${month.slice(5)}/${month.slice(0, 4)}`) : `${md(days[0]!)} – ${md(days[6]!)}`;
  const nowMin = minutesOf(isoToVnLocal(Date.now()).slice(11));
  const hours = Array.from({ length: to - from }, (_, i) => from + i);

  return (
    <div className={c.cal}>
      <div className={c.top}>
        <div className={c.badge} aria-hidden>
          <small>{en ? MONTH_EN[Number(am) - 1] : `T${Number(am)}`}</small>
          <b>{Number(ad)}</b>
        </div>
        <div className={c.date}>
          <h3>{en ? `${MONTH_EN[Number(am) - 1]} ${Number(ad)}, ${ay}` : `${ad}/${am}/${ay}`}</h3>
          <span>{WEEKDAY[weekdayIndex(anchor)]}</span>
        </div>
        <span className={c.spacer} />
        <button className={c.pillBtn} onClick={() => setAnchor(today)}>Hôm nay</button>
        <div className={c.nav}>
          <button className={c.navBtn} onClick={() => setAnchor(shift(anchor, mode, -1))} aria-label="Trước">‹</button>
          <span className={c.navLabel}>{range}</span>
          <button className={c.navBtn} onClick={() => setAnchor(shift(anchor, mode, 1))} aria-label="Sau">›</button>
        </div>
        <div className={c.tabs} role="group" aria-label="Chế độ xem">
          <button className={c.tab} aria-pressed={mode === "week"} onClick={() => setMode("week")}>Tuần</button>
          <button className={c.tab} aria-pressed={mode === "month"} onClick={() => setMode("month")}>Tháng</button>
        </div>
      </div>

      <div className={c.bar}>
        <div className={c.tabs} role="group" aria-label="Nền tảng">
          <button className={c.tab} aria-pressed={platform === "all"} onClick={() => setPlatform("all")}>Tất cả</button>
          {PLATFORMS.map((pl) => (
            <button key={pl} className={c.tab} aria-pressed={platform === pl} onClick={() => setPlatform(pl)}>
              <PlatformIcon platform={pl} size={14} className={c.picon} />
              {NAME[pl]}
            </button>
          ))}
        </div>
        <span className={c.spacer} />
        <label className={c.switch}>
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
          <span className={c.track} aria-hidden />
          Hiện bài đã đăng
        </label>
      </div>

      {posts === null ? (
        <Spinner />
      ) : mode === "week" ? (
        <div className={c.week} ref={weekRef}>
          <div className={c.weekHead}>
            <div />
            {days.map((day, i) => (
              <div key={day} className={c.colHead} data-today={day === today}>
                {(en ? DOW_EN : DOW)[i]}
                <b>{Number(day.slice(8))}</b>
              </div>
            ))}
          </div>
          <div className={c.weekBody} style={{ height: hours.length * HOUR_H }}>
            <div className={c.gutter} aria-hidden>
              {hours.map((h) => (
                <span key={h} style={{ top: (h - from) * HOUR_H + 1 }}>{`${pad(h)}:00`}</span>
              ))}
            </div>
            {days.map((day) => {
              const list = byDay.get(day) ?? [];
              const tops = list.map((p) => Math.max(0, ((minutesOf(timeOf(p)) / 60) - from) * HOUR_H));
              const lanes = layoutLanes(tops, EVENT_H);
              return (
                <div key={day} className={c.dayCol} {...dropProps(day, true)}>
                  {list.map((p, i) => {
                    const { lane, lanes: n } = lanes[i]!;
                    return (
                      <div
                        key={p.id}
                        className={c.ev}
                        {...eventProps(p)}
                        style={{ top: tops[i], left: `calc(${(lane / n) * 100}% + 4px)`, width: `calc(${100 / n}% - 8px)` }}
                      >
                        <span className={c.evTitle} data-i18n-skip>{p.videoTitle}</span>
                        <span className={c.evMeta}>
                          <PlatformIcon platform={p.platform} size={11} className={c.evIcon} />
                          {timeOf(p)}
                          {(p.status === "failed" || p.status === "published") && <span className={c.evState}>{STATUS_LABEL[p.status]}</span>}
                          {isPlatformScheduled(p) && <span className={c.evState} title={postStatusLabel(p)}>✓</span>}
                        </span>
                      </div>
                    );
                  })}
                  {day === today && nowMin / 60 >= from && nowMin / 60 <= to && <div className={c.now} style={{ top: (nowMin / 60 - from) * HOUR_H }} aria-hidden />}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className={c.month}>
          {(en ? DOW_EN : DOW).map((d) => (
            <div key={d} className={c.dow}>{d}</div>
          ))}
          {days.map((day) => (
            <div key={day} className={c.cell} data-out={day.slice(0, 7) !== month} data-today={day === today} {...dropProps(day)}>
              <span className={c.num}>{Number(day.slice(8))}</span>
              {(byDay.get(day) ?? []).map((p) => (
                <div key={p.id} className={c.ev} {...eventProps(p)}>
                  <PlatformIcon platform={p.platform} size={11} className={c.evIcon} />
                  <time>{timeOf(p)}</time>
                  <span className={c.evTitle} data-i18n-skip>{p.videoTitle}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <p className={c.hint}>Kéo bài đã hẹn giờ sang ngày khác để đổi lịch (giữ nguyên giờ). Giờ hiển thị theo giờ Việt Nam.</p>
    </div>
  );
}
