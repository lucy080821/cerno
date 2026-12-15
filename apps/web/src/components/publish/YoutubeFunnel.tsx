"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Spinner } from "@/components/Spinner";
import { postFormat, type VideoItem } from "@/lib/publish/types";
import { CardPlan, DEFAULT_LEAD, END_SCREEN_MIN_VIDEO_SEC, END_TEMPLATES, MAX_CARDS, NextVideo, mmss, parseClock, watchUrl, youtubeIdOf, type EndTemplate } from "@/lib/publish/yt-extras";
import { ApiError, api } from "./api";
import f from "./youtube-funnel.module.css";

/**
 * Kế hoạch "dẫn người xem từ Short sang video dài" của bài YouTube. Short: link video dài (vào mô tả + bình luận). Video dài: thẻ và end screen.
 * YouTube API không đặt được thẻ/end screen/video liên quan, nên ở đây chỉ LƯU KẾ HOẠCH, việc làm ở Studio nằm ở màn chi tiết video.
 */
export function YoutubeFunnel({ video, options, onChange }: { video: VideoItem; options: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const short = postFormat("youtube", video) === "short";
  return (
    <section className={f.card}>
      <div className={f.head}>
        <span className={f.badge} aria-hidden>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {short ? <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></> : <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 15h5" /></>}
          </svg>
        </span>
        <div>
          <h4 className={f.title}>{short ? "Dẫn người xem sang video dài" : "Thẻ và màn hình kết thúc"}</h4>
          <p className={f.sub}>{short ? "Short là cửa vào, video dài là đích: Cerno thêm link vào mô tả và bình luận." : "Lên kế hoạch ở đây, Cerno nhắc bạn làm ở YouTube Studio sau khi đăng."}</p>
        </div>
      </div>
      {short ? <NextForm options={options} onChange={onChange} /> : <><CardsForm video={video} options={options} onChange={onChange} /><EndScreenForm video={video} options={options} onChange={onChange} /></>}
    </section>
  );
}

function Group({ label, right, children }: { label: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className={f.group}>
      <div className={f.groupHead}>
        <span className={f.label}>{label}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

function NextForm({ options, onChange }: { options: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const saved = NextVideo.safeParse(options.next);
  const [url, setUrl] = useState(saved.success ? watchUrl(saved.data.videoId) : "");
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
  const id = youtubeIdOf(url);
  const bad = url.trim() !== "" && !id;
  return (
    <>
      <Group label="Video đích">
        <div className={f.target}>
          <div className={f.targetFields}>
            {mine.length > 0 && (
              <select
                className={f.select}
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
              className={f.input}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                push(e.target.value, lead, comment);
              }}
              placeholder="Hoặc dán link video YouTube của kênh"
            />
            {bad && <span className={f.hint}>Chưa nhận ra link YouTube này.</span>}
          </div>
          <div className={f.thumb} aria-hidden>
            {id ? <img src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" referrerPolicy="no-referrer" /> : <div className={f.thumbEmpty}>▶</div>}
          </div>
        </div>
      </Group>
      <Group label="Câu dẫn">
        <input
          className={f.input}
          value={lead}
          maxLength={120}
          onChange={(e) => {
            setLead(e.target.value);
            push(url, e.target.value, comment);
          }}
          placeholder={`Câu dẫn trước link (mặc định: ${DEFAULT_LEAD})`}
        />
        {id && (
          <div className={f.preview}>
            <span className={f.previewLabel}>Sẽ thêm vào cuối mô tả</span>
            <span data-i18n-skip>{`${lead.trim() || DEFAULT_LEAD} ${watchUrl(id)}`}</span>
          </div>
        )}
      </Group>
      <div className={f.switchRow} onClick={() => { setComment(!comment); push(url, lead, !comment); }}>
        <span className={f.switchText}>
          <span className={f.switchTitle}>Đăng bình luận có link</span>
          <span className={f.switchSub}>Cerno đăng bình luận trên Short, bạn tự ghim ở YouTube Studio.</span>
        </span>
        <button type="button" role="switch" aria-checked={comment} aria-label="Đăng bình luận có link" className={f.switch} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), setComment(!comment), push(url, lead, !comment))} />
      </div>
      <div className={f.tip}>
        <span aria-hidden>💡</span>
        <span>Việc gắn "video liên quan" làm ở YouTube Studio, Cerno sẽ nhắc ở màn chi tiết video sau khi đăng.</span>
      </div>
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
    <Group label="Thẻ (cards)" right={<span className={f.count}>{rows.length}/{MAX_CARDS}</span>}>
      {rows.length === 0 && <div className={f.empty}>Chưa có thẻ nào. Thêm tay hoặc để AI gợi ý từ lời thoại.</div>}
      {rows.map((r, i) => (
        <div key={i} className={f.cardRow}>
          <input
            className={`${f.input} ${f.time}`}
            defaultValue={mmss(r.atSec)}
            key={`${i}-${r.atSec}`}
            aria-label="Phút:giây"
            onBlur={(e) => {
              const sec = parseClock(e.currentTarget.value);
              if (sec === null) e.currentTarget.value = mmss(r.atSec);
              else patch(i, { atSec: sec });
            }}
          />
          <input className={f.input} value={r.target} onChange={(e) => patch(i, { target: e.target.value })} placeholder="Link video/playlist đích" />
          <input className={f.input} value={r.label} maxLength={30} onChange={(e) => patch(i, { label: e.target.value })} placeholder="Chữ gợi ý (≤ 30 ký tự)" />
          <button type="button" className={f.iconBtn} onClick={() => set(rows.filter((_, j) => j !== i))} aria-label="Xoá thẻ">✕</button>
        </div>
      ))}
      <div className={f.actions}>
        <button type="button" className={f.btn} disabled={rows.length >= MAX_CARDS} onClick={() => set([...rows, { atSec: 0, target: "", label: "" }])}>＋ Thêm thẻ</button>
        <button type="button" className={`${f.btn} ${f.ai}`} disabled={busy} onClick={suggest}>{busy ? <><Spinner size={12} inline />Đang đọc lời thoại…</> : "✨ AI gợi ý mốc thẻ"}</button>
      </div>
      {err && <span className={f.err} data-i18n-skip>{err}</span>}
    </Group>
  );
}

/** Hình minh hoạ bố cục end screen (khung 16:9 tối). */
function TileArt({ kind }: { kind: EndTemplate | "" }) {
  const box = "#3b4a73";
  return (
    <svg viewBox="0 0 160 90" aria-hidden>
      {kind === "" && <path d="M60 30l40 30M100 30L60 60" stroke="#64748b" strokeWidth="5" strokeLinecap="round" />}
      {kind === "video_subscribe" && <><rect x="14" y="16" width="86" height="58" rx="5" fill={box} /><circle cx="128" cy="45" r="16" fill="#ef4444" /></>}
      {kind === "two_videos" && <><rect x="12" y="20" width="64" height="50" rx="5" fill={box} /><rect x="84" y="20" width="64" height="50" rx="5" fill={box} /></>}
      {kind === "playlist" && <><rect x="14" y="22" width="86" height="52" rx="5" fill={box} /><rect x="22" y="14" width="70" height="6" rx="3" fill="#5b6b99" /><circle cx="128" cy="45" r="16" fill="#ef4444" /></>}
    </svg>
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
  const kinds: (EndTemplate | "")[] = ["", ...(Object.keys(END_TEMPLATES) as EndTemplate[])];
  return (
    <Group label="Màn hình kết thúc (end screen)">
      <div className={f.tiles} role="radiogroup" aria-label="Màn hình kết thúc (end screen)">
        {kinds.map((k) => (
          <button key={k || "none"} type="button" role="radio" aria-checked={template === k} className={f.tile} onClick={() => push(k, seconds, targets)}>
            <span className={f.tileArt}><TileArt kind={k} /></span>
            <span className={f.tileName}>{k ? END_TEMPLATES[k] : "Không dùng"}</span>
          </button>
        ))}
      </div>
      {template && (
        <>
          <div className={f.range}>
            <input type="range" min={5} max={20} value={seconds} onChange={(ev) => push(template, Number(ev.target.value), targets)} aria-label="Số giây cuối" />
            <span className={f.rangeVal}>{`${seconds} giây cuối`}</span>
          </div>
          <input
            className={f.input}
            value={targets}
            onChange={(ev) => {
              setTargets(ev.target.value);
              push(template, seconds, ev.target.value);
            }}
            placeholder="Video/playlist đích (link, ngăn bằng dấu phẩy, tối đa 2)"
          />
          {tooShort && <span className={f.note}>Video ngắn hơn 25 giây: YouTube không cho bật end screen.</span>}
        </>
      )}
    </Group>
  );
}
