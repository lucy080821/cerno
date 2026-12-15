"use client";

import { useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { postFormat, type VideoItem } from "@/lib/publish/types";
import { CardPlan, DEFAULT_LEAD, END_SCREEN_MIN_VIDEO_SEC, END_TEMPLATES, MAX_CARDS, NextVideo, mmss, parseClock, youtubeIdOf, type EndTemplate } from "@/lib/publish/yt-extras";
import { ApiError, api } from "./api";
import s from "./publish.module.css";

/**
 * Kế hoạch "dẫn người xem từ Short sang video dài" của bài YouTube. Short: link video dài (vào mô tả + bình luận). Video dài: thẻ và end screen.
 * YouTube API không đặt được thẻ/end screen/video liên quan, nên ở đây chỉ LƯU KẾ HOẠCH, việc làm ở Studio nằm ở màn chi tiết video.
 */
export function YoutubeFunnel({ video, options, onChange }: { video: VideoItem; options: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const format = postFormat("youtube", video);
  return (
    <div className={s.field} style={{ gridColumn: "1 / -1", gap: 10 }}>
      <label className={s.label}>{format === "short" ? "Dẫn người xem sang video dài" : "Thẻ và màn hình kết thúc"}</label>
      {format === "short" ? <NextForm options={options} onChange={onChange} /> : <><CardsForm video={video} options={options} onChange={onChange} /><EndScreenForm video={video} options={options} onChange={onChange} /></>}
    </div>
  );
}

function NextForm({ options, onChange }: { options: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const saved = NextVideo.safeParse(options.next);
  const [url, setUrl] = useState(saved.success ? `https://www.youtube.com/watch?v=${saved.data.videoId}` : "");
  const [lead, setLead] = useState(saved.success ? (saved.data.lead ?? "") : "");
  const [comment, setComment] = useState(saved.success ? saved.data.comment : true);
  const [mine, setMine] = useState<{ url: string; title: string }[]>([]);
  useEffect(() => {
    let off = false;
    api
      .posts()
      .then((r) => !off && setMine(r.posts.filter((p) => p.platform === "youtube" && p.status === "published" && p.remoteUrl?.includes("/watch?v=")).map((p) => ({ url: p.remoteUrl!, title: p.videoTitle }))))
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, []);
  const push = (u: string, l: string, c: boolean) => {
    const id = youtubeIdOf(u);
    onChange({ next: id ? { videoId: id, lead: l.trim() || undefined, comment: c } : undefined });
  };
  const bad = url.trim() !== "" && !youtubeIdOf(url);
  return (
    <>
      {mine.length > 0 && (
        <select
          className={s.select}
          value={mine.some((m) => m.url === url) ? url : ""}
          onChange={(e) => {
            setUrl(e.target.value);
            push(e.target.value, lead, comment);
          }}
        >
          <option value="">Chọn video dài đã đăng qua Cerno…</option>
          {mine.map((m) => (
            <option key={m.url} value={m.url} data-i18n-skip>{m.title}</option>
          ))}
        </select>
      )}
      <input
        className={s.input}
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          push(e.target.value, lead, comment);
        }}
        placeholder="Hoặc dán link video YouTube của kênh"
      />
      {bad && <span className={`${s.small} ${s.muted}`}>Chưa nhận ra link YouTube này.</span>}
      <input
        className={s.input}
        value={lead}
        maxLength={120}
        onChange={(e) => {
          setLead(e.target.value);
          push(url, e.target.value, comment);
        }}
        placeholder={`Câu dẫn trước link (mặc định: ${DEFAULT_LEAD})`}
      />
      <label className={s.check}>
        <input
          type="checkbox"
          checked={comment}
          onChange={(e) => {
            setComment(e.target.checked);
            push(url, lead, e.target.checked);
          }}
        />
        <span>Đăng thêm bình luận có link trên Short (bạn tự ghim ở YouTube Studio)</span>
      </label>
      <span className={`${s.small} ${s.muted}`}>Link được thêm vào cuối mô tả. Việc gắn "video liên quan" làm ở YouTube Studio, Cerno sẽ nhắc ở màn chi tiết video sau khi đăng.</span>
    </>
  );
}

interface Row {
  atSec: number;
  target: string;
  label: string;
}

function CardsForm({ video, options, onChange }: { video: VideoItem; options: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const [rows, setRows] = useState<Row[]>(() => {
    const p = CardPlan.array().safeParse(options.cards);
    return p.success ? p.data : [];
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Chỉ lưu các thẻ đã có đích; dòng đang nhập dở ở lại trong màn này.
  const set = (next: Row[]) => {
    setRows(next);
    const ok = next.filter((r) => r.target.trim()).map((r) => ({ ...r, target: r.target.trim(), label: r.label.trim().slice(0, 30) }));
    onChange({ cards: ok.length ? ok : undefined });
  };
  const patch = (i: number, p: Partial<Row>) => set(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const suggest = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.suggestCards(video.id);
      if (!r.cards.length) setErr("AI chưa tìm được mốc phù hợp, hãy thêm tay.");
      else set(r.cards.map((c) => ({ atSec: c.atSec, target: "", label: c.label })));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Không gợi ý được, thử lại sau.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "70px 1fr 1fr auto", gap: 6 }}>
          <input
            className={s.input}
            defaultValue={mmss(r.atSec)}
            key={`${i}-${r.atSec}`}
            aria-label="Phút:giây"
            onBlur={(e) => {
              const sec = parseClock(e.currentTarget.value);
              if (sec === null) e.currentTarget.value = mmss(r.atSec);
              else patch(i, { atSec: sec });
            }}
          />
          <input className={s.input} value={r.target} onChange={(e) => patch(i, { target: e.target.value })} placeholder="Link video/playlist đích" />
          <input className={s.input} value={r.label} maxLength={30} onChange={(e) => patch(i, { label: e.target.value })} placeholder="Chữ gợi ý (≤ 30 ký tự)" />
          <button type="button" className={s.btn} onClick={() => set(rows.filter((_, j) => j !== i))} aria-label="Xoá thẻ">✕</button>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className={s.btn} disabled={rows.length >= MAX_CARDS} onClick={() => set([...rows, { atSec: 0, target: "", label: "" }])}>＋ Thêm thẻ</button>
        <button type="button" className={s.btn} disabled={busy} onClick={suggest}>{busy ? <><Spinner size={12} inline />Đang đọc lời thoại…</> : "✨ AI gợi ý mốc thẻ"}</button>
      </div>
      {err && <span className={`${s.small} ${s.muted}`} data-i18n-skip>{err}</span>}
    </>
  );
}

function EndScreenForm({ video, options, onChange }: { video: VideoItem; options: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const e = (options.endScreen ?? null) as { template?: EndTemplate; seconds?: number; targets?: string[] } | null;
  const [targets, setTargets] = useState((e?.targets ?? []).join(", "));
  const push = (template: EndTemplate | "", seconds: number, t: string) =>
    onChange({ endScreen: template ? { template, seconds, targets: t.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 2) } : undefined });
  const template = e?.template ?? "";
  const seconds = e?.seconds ?? 10;
  const tooShort = video.durationSec !== null && video.durationSec < END_SCREEN_MIN_VIDEO_SEC;
  return (
    <>
      <div className={s.two}>
        <select className={s.select} value={template} onChange={(ev) => push(ev.target.value as EndTemplate | "", seconds, targets)}>
          <option value="">Không lên kế hoạch end screen</option>
          {(Object.keys(END_TEMPLATES) as EndTemplate[]).map((k) => (
            <option key={k} value={k}>{END_TEMPLATES[k]}</option>
          ))}
        </select>
        <input className={s.input} type="number" min={5} max={20} value={seconds} disabled={!template} onChange={(ev) => push(template, Math.min(20, Math.max(5, Math.round(Number(ev.target.value)) || 10)), targets)} aria-label="Số giây cuối" />
      </div>
      {template && (
        <input
          className={s.input}
          value={targets}
          onChange={(ev) => {
            setTargets(ev.target.value);
            push(template, seconds, ev.target.value);
          }}
          placeholder="Video/playlist đích (link, ngăn bằng dấu phẩy, tối đa 2)"
        />
      )}
      {template && tooShort && <span className={`${s.small} ${s.muted}`}>Video ngắn hơn 25 giây: YouTube không cho bật end screen.</span>}
    </>
  );
}
