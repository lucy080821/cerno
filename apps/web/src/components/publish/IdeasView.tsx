"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { useLang } from "@/lib/i18n/store";
import { IDEA_COUNT, Idea, MAX_TOPIC, ideaText } from "@/lib/publish/ideas";
import { showPlanLimit } from "@/lib/upgrade";
import { ApiError, api } from "./api";
import s from "./publish.module.css";
import v from "./ideas.module.css";

type Item = Idea & { script?: string };
const KEY = "cerno.ideas";
/** shortcut: kết quả chỉ nhớ ở trình duyệt này; cần xem trên máy khác hoặc chia sẻ trong nhóm thì lưu vào DB. */
function saved(): { topic: string; items: Item[] } {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as { topic?: unknown; items?: unknown } | null;
    const items = (Array.isArray(r?.items) ? r.items : []).flatMap((x: unknown) => {
      const i = Idea.safeParse(x);
      const script = (x as Item | null)?.script;
      return i.success ? [{ ...i.data, ...(typeof script === "string" ? { script } : {}) }] : [];
    });
    return { topic: typeof r?.topic === "string" ? r.topic : "", items };
  } catch {
    return { topic: "", items: [] };
  }
}

/** Tab Ý tưởng (gói Trả phí): AI gợi ý video mới từ thư viện và lượt xem của kênh, rồi viết kịch bản cho ý tưởng được chọn. */
export function IdeasView({ onGoAi }: { onGoAi: () => void }) {
  const dialog = useDialog();
  const lang = useLang((st) => st.lang);
  const [topic, setTopic] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState<"ideas" | number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  useEffect(() => {
    const r = saved();
    setTopic(r.topic);
    setItems(r.items);
  }, []);
  const keep = (next: Item[]) => {
    setItems(next);
    try {
      localStorage.setItem(KEY, JSON.stringify({ topic, items: next }));
    } catch {
      /* trình duyệt chặn lưu: vẫn xem được trong phiên này */
    }
  };

  async function run(what: "ideas" | number, job: () => Promise<void>) {
    setBusy(what);
    setErr(null);
    try {
      await job();
    } catch (e) {
      if (e instanceof ApiError && e.body.code === "plan_limit") await showPlanLimit(dialog, e.message);
      else if (e instanceof ApiError && e.body.needKey) {
        if (await dialog.confirm({ title: "Chưa có API key AI", message: e.message, confirmText: "Mở Cài đặt AI" })) onGoAi();
      } else setErr(e instanceof ApiError ? e.message : "AI đang bận, thử lại sau ít phút nhé.");
    } finally {
      setBusy(null);
    }
  }
  const suggest = (e: FormEvent) => {
    e.preventDefault();
    void run("ideas", async () => {
      if (items.some((i) => i.script) && !(await dialog.confirm({ title: "Thay các ý tưởng đang có?", message: "Kịch bản đã viết ở trang này sẽ mất. Hãy sao chép trước nếu bạn còn cần.", confirmText: "Gợi ý mới" }))) return;
      keep((await api.ideas(topic.trim(), lang)).ideas);
    });
  };
  const write = (n: number) => run(n, async () => {
    const { script } = await api.script(items[n]!, lang);
    keep(items.map((x, i) => (i === n ? { ...x, script } : x)));
  });
  async function copy(n: number) {
    try {
      await navigator.clipboard.writeText(ideaText(items[n]!, items[n]!.script));
      setCopied(n);
    } catch {
      setErr("Trình duyệt không cho sao chép. Hãy bôi đen rồi sao chép bằng tay.");
    }
  }

  return (
    <>
      <div className={s.head}>
        <div>
          <div className={s.title}>Ý tưởng video</div>
          <p className={s.lead}>AI đọc các video và lượt xem của kênh bạn, gợi ý {IDEA_COUNT} video nên làm tiếp và viết sẵn kịch bản. Có trong gói Trả phí.</p>
        </div>
      </div>
      <form className={v.form} onSubmit={suggest}>
        <input className={s.input} value={topic} maxLength={MAX_TOPIC} onChange={(e) => setTopic(e.target.value)} placeholder="Chủ đề muốn làm (bỏ trống để AI tự chọn theo kênh)" aria-label="Chủ đề muốn làm" />
        <button className={`${s.btn} ${s.primary}`} disabled={busy !== null}>{busy === "ideas" ? <><Spinner size={13} inline /> Đang nghĩ…</> : items.length ? "Gợi ý mới" : "Gợi ý ý tưởng"}</button>
      </form>
      {err && <div className={`${s.notice} ${s.err}`} role="alert">{err}</div>}
      <div className={v.grid}>
        {items.map((x, n) => (
          <article key={`${n}-${x.title}`} className={v.card} data-open={x.script ? "1" : undefined}>
            <span className={v.kind}>{x.format === "long" ? "Video dài" : "Short"}</span>
            <h2 className={v.title} data-i18n-skip>{x.title}</h2>
            {x.hook && <p className={v.hook} data-i18n-skip>“{x.hook}”</p>}
            {x.why && <p className={v.why} data-i18n-skip>{x.why}</p>}
            {x.script ? <div className={v.script} data-i18n-skip>{x.script}</div> : <ul className={v.outline} data-i18n-skip>{x.outline.map((o) => <li key={o}>{o}</li>)}</ul>}
            <div className={v.acts}>
              <button className={s.btn} onClick={() => void write(n)} disabled={busy !== null}>{busy === n ? <><Spinner size={13} inline /> Đang viết…</> : x.script ? "Viết lại kịch bản" : "Viết kịch bản"}</button>
              <button className={s.btn} onClick={() => void copy(n)}>{copied === n ? "Đã sao chép" : "Sao chép"}</button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
