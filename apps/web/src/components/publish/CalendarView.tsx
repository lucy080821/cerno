"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PLATFORM_LABEL, STATUS_LABEL, isoToVnLocal, vnDay, vnLocalToIso, type PostItem } from "@/lib/publish/types";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, api } from "./api";
import s from "./publish.module.css";

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const SHORT: Record<string, string> = { facebook: "FB", youtube: "YT", tiktok: "TT" };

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

/** Lịch tuần/tháng: mỗi ô là bài theo nền tảng; kéo thả bài đang hẹn giờ sang ngày khác (giữ nguyên giờ) để đổi lịch. */
export function CalendarView({ version, onOpen }: { version: number; onOpen: (videoId: string) => void }) {
  const dialog = useDialog();
  const today = vnDay(Date.now());
  const [mode, setMode] = useState<"week" | "month">("month");
  const [anchor, setAnchor] = useState(today);
  const [posts, setPosts] = useState<PostItem[] | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const days = useMemo(() => calendarDays(anchor, mode), [anchor, mode]);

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
      const k = vnDay(at);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    for (const list of m.values()) list.sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
    return m;
  }, [posts]);

  async function drop(day: string, id: string) {
    const p = posts?.find((x) => x.id === id);
    if (!p?.scheduledAt || p.status !== "scheduled") return;
    const time = isoToVnLocal(p.scheduledAt).slice(11);
    const at = vnLocalToIso(`${day}T${time}`);
    if (!at || vnDay(p.scheduledAt) === day) return;
    try {
      await api.reschedule(id, at);
      await load();
    } catch (e) {
      await dialog.alert({ title: "Không đổi được giờ", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  const month = anchor.slice(0, 7);
  return (
    <div className={s.panel}>
      <div className={s.calHead}>
        <button className={s.btn} onClick={() => setAnchor(shift(anchor, mode, -1))} aria-label="Trước">‹</button>
        <button className={s.btn} onClick={() => setAnchor(today)}>Hôm nay</button>
        <button className={s.btn} onClick={() => setAnchor(shift(anchor, mode, 1))} aria-label="Sau">›</button>
        <strong>{mode === "month" ? `${month.slice(5)}/${month.slice(0, 4)}` : `${days[0]!.slice(8)}/${days[0]!.slice(5, 7)} – ${days[6]!.slice(8)}/${days[6]!.slice(5, 7)}`}</strong>
        <span className={s.spacer} />
        <button className={s.chip} aria-pressed={mode === "week"} onClick={() => setMode("week")}>Tuần</button>
        <button className={s.chip} aria-pressed={mode === "month"} onClick={() => setMode("month")}>Tháng</button>
      </div>
      {posts === null ? (
        <Spinner />
      ) : (
        <div className={s.cal}>
          {DOW.map((d) => (
            <div key={d} className={s.calDow}>{d}</div>
          ))}
          {days.map((day) => (
            <div
              key={day}
              className={s.calDay}
              data-out={mode === "month" && day.slice(0, 7) !== month}
              data-today={day === today}
              data-over={over === day}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(day);
              }}
              onDragLeave={() => setOver((o) => (o === day ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                void drop(day, e.dataTransfer.getData("text/post-id"));
              }}
              style={mode === "week" ? { minHeight: 220 } : undefined}
            >
              <span className={s.calNum}>{Number(day.slice(8))}</span>
              {(byDay.get(day) ?? []).map((p) => {
                const at = p.status === "published" && p.publishedAt ? p.publishedAt : p.scheduledAt!;
                return (
                  <div
                    key={p.id}
                    className={s.calItem}
                    data-p={p.platform}
                    data-s={p.status}
                    draggable={p.status === "scheduled"}
                    onDragStart={(e) => e.dataTransfer.setData("text/post-id", p.id)}
                    onClick={() => onOpen(p.videoId)}
                    title={`${PLATFORM_LABEL[p.platform]} · ${STATUS_LABEL[p.status]} · ${p.videoTitle}`}
                  >
                    {isoToVnLocal(at).slice(11)} {SHORT[p.platform]} <span data-i18n-skip>{p.videoTitle}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <p className={`${s.small} ${s.muted}`} style={{ marginTop: 8 }}>Kéo bài đã hẹn giờ sang ngày khác để đổi lịch (giữ nguyên giờ). Giờ hiển thị theo giờ Việt Nam.</p>
    </div>
  );
}
