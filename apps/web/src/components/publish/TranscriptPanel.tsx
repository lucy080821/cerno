"use client";

import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { cutRanges, keptWords, suggestCuts, timelineOf } from "@/lib/publish/text-edit";
import type { TSegment, TWord } from "@/lib/publish/transcript";
import { fmtTime, type Clip } from "@/lib/publish/video-edit";
import s from "./transcript-panel.module.css";
import v from "./video-editor.module.css";

export interface Speech {
  words: TWord[];
  segments: TSegment[];
}

interface Props {
  speech: Speech;
  clips: Clip[];
  srcId: string;
  /** Giây đang phát, tính theo file nguồn; đang phát nguồn khác thì null. */
  now: number | null;
  /** Tua tới giây này của dải đã ghép. */
  onSeek: (t: number) => void;
  onCut: (ranges: Array<[number, number]>, count: number) => void;
}

/** Trạng thái từng từ gói thành chuỗi ("c" đã cắt, "p" đang chọn, "." còn nguyên) để câu không đổi thì khỏi vẽ lại: video dài có hàng chục nghìn từ. */
const Sentence = memo(function Sentence({ words, from, marks, active, onPick, onSeek }: { words: TWord[]; from: number; marks: string; active: number; onPick: (from: number, to: number) => void; onSeek: (i: number) => void }) {
  const all = !/[.]/.test(marks) && marks.includes("p");
  return (
    <div className={s.sentence}>
      <button type="button" className={s.time} onClick={() => onSeek(from)} title="Nghe từ đây">{fmtTime(words[0]!.s)}</button>
      <p className={s.words} data-i18n-skip>
        {words.map((w, k) => (
          <span key={k}><span data-w={from + k} data-mark={marks[k]} data-on={active === k ? "1" : undefined}>{w.t}</span> </span>
        ))}
      </p>
      <button type="button" className={s.pickAll} aria-pressed={all} disabled={!/[.p]/.test(marks)} onClick={() => onPick(from, from + words.length - 1)}>{all ? "Bỏ chọn" : "Chọn câu"}</button>
    </div>
  );
});

/** Sửa video bằng chữ: chọn từ hoặc câu trong lời thoại rồi cắt, đoạn video tương ứng mất theo. Hoàn tác bằng nút hoàn tác chung của trình sửa. */
export function TranscriptPanel({ speech, clips, srcId, now, onSeek, onCut }: Props) {
  const { words, segments } = speech;
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [none, setNone] = useState(false);
  /** Đang kéo chọn: từ bắt đầu, và là chọn thêm hay bỏ chọn. */
  const drag = useRef<{ from: number; add: boolean; base: ReadonlySet<number> } | null>(null);
  const last = useRef<number | null>(null);

  const kept = useMemo(() => keptWords(clips, srcId, words), [clips, srcId, words]);
  const sentences = useMemo(() => {
    const starts = segments.slice(1).map((g) => words.findIndex((w) => w.s >= g.s)).filter((i) => i > 0);
    const at = [0, ...new Set(starts)];
    return at.map((from, k) => ({ from, words: words.slice(from, at[k + 1] ?? words.length) })).filter((x) => x.words.length);
  }, [segments, words]);
  const live = [...picked].filter((i) => kept[i]);
  const active = now === null ? -1 : words.findIndex((w) => now >= w.s && now < w.e);

  const range = (base: ReadonlySet<number>, a: number, b: number, add: boolean) => {
    const next = new Set(base);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
      if (add && kept[i]) next.add(i);
      else next.delete(i);
    }
    return next;
  };
  const pickRef = useRef((_from: number, _to: number) => {});
  pickRef.current = (from, to) => {
    let full = true;
    for (let i = from; i <= to; i++) if (kept[i] && !picked.has(i)) full = false;
    setPicked(range(picked, from, to, !full));
  };
  const seekRef = useRef((_i: number) => {});
  seekRef.current = (i) => {
    const k = words.findIndex((_, j) => j >= i && kept[j]);
    const t = k < 0 ? null : timelineOf(clips, srcId, words[k]!.s);
    if (t !== null) onSeek(t);
  };
  const stable = useMemo(() => ({ pick: (a: number, b: number) => pickRef.current(a, b), seek: (i: number) => seekRef.current(i) }), []);

  const wordAt = (e: PointerEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-w]");
    return el ? Number(el.dataset.w) : null;
  };
  const down = (e: PointerEvent) => {
    const i = wordAt(e);
    if (i === null || e.button !== 0) return;
    if (e.shiftKey && last.current !== null) return setPicked(range(picked, last.current, i, true));
    const add = !picked.has(i);
    drag.current = { from: i, add, base: picked };
    last.current = i;
    setPicked(range(picked, i, i, add));
  };
  // Màn cảm ứng: vuốt là cuộn danh sách nên chỉ chạm từng từ, không kéo chọn.
  const over = (e: PointerEvent) => {
    const d = drag.current;
    const i = wordAt(e);
    if (!d || i === null || e.pointerType !== "mouse") return;
    last.current = i;
    setPicked(range(d.base, d.from, i, d.add));
  };
  useEffect(() => {
    const up = () => (drag.current = null);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const cut = () => {
    if (!live.length) return;
    onCut(cutRanges(words, new Set(live)), live.length);
    setPicked(new Set());
  };
  // Đang chọn từ thì Delete cắt từ và Esc bỏ chọn, thay cho phím tắt chung của trình sửa (xoá cả đoạn, đóng trình sửa).
  useEffect(() => {
    if (!live.length) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? "")) return;
      if (e.key !== "Delete" && e.key !== "Backspace" && e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") setPicked(new Set());
      else cut();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const suggest = () => {
    const found = suggestCuts(words).filter((i) => kept[i]);
    setNone(!found.length);
    setPicked(new Set([...picked, ...found]));
  };

  return (
    <div className={s.wrap}>
      <span className={v.label}>Sửa bằng lời thoại</span>
      <p className={v.hint}>Bấm hoặc kéo qua các từ muốn bỏ rồi cắt, đoạn video đó mất theo. Bấm giờ ở đầu câu để nghe.</p>
      <button type="button" className={v.btn} onClick={suggest}>Tìm từ đệm và câu nói lặp</button>
      {none && <p className={v.hint} role="status">Không thấy từ đệm hay câu nói lặp nào.</p>}
      <div className={s.list} onPointerDown={down} onPointerOver={over}>
        {sentences.map((g) => (
          <Sentence
            key={g.from}
            words={g.words}
            from={g.from}
            marks={g.words.map((_, k) => (!kept[g.from + k] ? "c" : picked.has(g.from + k) ? "p" : ".")).join("")}
            active={active >= g.from && active < g.from + g.words.length ? active - g.from : -1}
            onPick={stable.pick}
            onSeek={stable.seek}
          />
        ))}
      </div>
      <div className={s.foot}>
        <button type="button" className={v.primary} onClick={cut} disabled={!live.length}>{live.length ? `Cắt ${live.length} từ đã chọn` : "Chọn từ để cắt"}</button>
        {live.length > 0 && <button type="button" className={v.ghost} onClick={() => setPicked(new Set())}>Bỏ chọn</button>}
      </div>
    </div>
  );
}
