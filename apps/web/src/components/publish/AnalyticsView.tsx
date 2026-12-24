"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PLATFORM_LABEL, type Platform, type PostItem } from "@/lib/publish/types";
import { ANALYTICS_DAYS, analyze, engagementOf, type AnalyticsDays } from "@/lib/publish/analytics";
import { fmtDelta } from "@/lib/admin/format";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, api } from "./api";
import { PlatformIcon } from "./PlatformIcon";
import s from "./publish.module.css";
import c from "./calendar.module.css";
import a from "./analytics.module.css";

const num = (n: number | null | undefined, digits = 0) => (n === null || n === undefined ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: digits }));
const pct = (n: number | null) => (n === null ? "—" : `${num(n, 1)}%`);
const dmy = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const minutes = (n: number | null) => (n === null ? "—" : n >= 120 ? `${num(n / 60, 1)} giờ` : `${num(n, 1)} phút`);

const Name = ({ p }: { p: Platform }) => <span className={s.platformCell}><PlatformIcon platform={p} size={16} />{PLATFORM_LABEL[p]}</span>;

function Kpi({ label, value, note, delta }: { label: string; value: string; note?: string; delta?: string | null }) {
  return (
    <div className={a.kpi}>
      <span>{label}</span>
      <b>{value}{delta && <em>{delta}</em>}</b>
      {note && <small>{note}</small>}
    </div>
  );
}

function Block({ title, hint, empty, children }: { title: string; hint?: string; empty?: boolean; children: ReactNode }) {
  return (
    <section className={s.panel}>
      <h2 className={a.h2}>{title}</h2>
      {hint && <p className={a.hint}>{hint}</p>}
      {empty ? <p className={s.muted}>Chưa có dữ liệu trong khoảng này</p> : children}
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead><tr>{head.map((h, i) => <th key={h} className={i ? s.num : undefined}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={k ? s.num : undefined}>{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** Mốc trục đẹp phía trên giá trị lớn nhất, chẵn để mốc giữa vẫn là số nguyên. */
function niceMax(v: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(2, v)));
  return Math.max(2, [1, 2, 4, 6, 8, 10].map((m) => m * p).find((x) => x >= v)!);
}

/** Cột theo thời gian, một trục; rê chuột hoặc Tab vào từng mốc để xem số, bảng số nằm ngay dưới. */
function Columns({ series, rows }: { series: { label: string; of: (i: number) => number }[]; rows: string[] }) {
  const max = niceMax(Math.max(...rows.flatMap((_, i) => series.map((x) => x.of(i)))));
  const every = Math.ceil(rows.length / 8);
  return (
    <div className={a.chart}>
      {series.length > 1 && <div className={a.legend}>{series.map((x, n) => <span key={x.label}><i data-n={n} />{x.label}</span>)}</div>}
      <div className={a.plot}>
        <div className={a.axis} aria-hidden>{[max, max / 2, 0].map((v) => <span key={v}>{num(v)}</span>)}</div>
        <div className={a.bars}>
          {rows.map((date, i) => (
            <div key={date} className={a.slot} tabIndex={0} data-edge={i < rows.length * 0.2 ? "start" : i > rows.length * 0.8 ? "end" : undefined}>
              {series.map((x, n) => <i key={x.label} data-n={n} style={{ height: `${(x.of(i) / max) * 100}%` }} />)}
              {i % every === 0 && <small data-i18n-skip>{dmy(date).slice(0, 5)}</small>}
              <div className={a.tip}>
                <b data-i18n-skip>{dmy(date)}</b>
                {series.map((x, n) => <span key={x.label}><i data-n={n} /><span>{x.label}</span><em>{num(x.of(i))}</em></span>)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <details className={a.data}>
        <summary>Xem bảng số</summary>
        <Table head={["Từ ngày", ...series.map((x) => x.label)]} rows={rows.map((d, i) => [dmy(d), ...series.map((x) => num(x.of(i)))])} />
      </details>
    </div>
  );
}

/** Trang Phân tích của khách: hiệu quả bài và chất lượng đăng bài của workspace, tính ở trình duyệt từ `/api/publish/posts`. */
export function AnalyticsView({ version, onOpen }: { version: number; onOpen: (videoId: string) => void }) {
  const dialog = useDialog();
  const [posts, setPosts] = useState<PostItem[] | null>(null);
  const [error, setError] = useState(false);
  const [days, setDays] = useState<AnalyticsDays>(30);
  const [platform, setPlatform] = useState<Platform | "">("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      // shortcut: API trả tối đa 1.000 bài gần nhất; workspace đăng nhiều hơn mức đó trong khoảng đang xem thì chuyển sang tính bằng SQL.
      setPosts((await api.posts()).posts);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => void load(), [load, version]);

  async function refresh() {
    setBusy(true);
    try {
      await api.refreshStats();
      await load();
    } catch (e) {
      await dialog.alert({ title: "Không cập nhật được số liệu", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    } finally {
      setBusy(false);
    }
  }

  const used = useMemo(() => (Object.keys(PLATFORM_LABEL) as Platform[]).filter((p) => posts?.some((x) => x.platform === p)), [posts]);
  const r = useMemo(() => analyze((posts ?? []).filter((p) => !platform || p.platform === platform), days, Date.now()), [posts, platform, days]);
  const t = r.totals;
  const dates = r.timeline.map((x) => x.date);
  const daily = days <= 30;

  return (
    <>
      <div className={s.head}>
        <div>
          <h1 className={s.title}>Phân tích</h1>
          <p className={s.lead}>Bài nào hiệu quả, nền tảng nào tốt nhất và nên đăng giờ nào.</p>
        </div>
        <button className={s.btn} disabled={busy} onClick={() => void refresh()}>{busy ? "Đang cập nhật…" : "Cập nhật ngay"}</button>
      </div>
      <div className={s.filters}>
        <div className={c.tabs} role="group" aria-label="Khoảng thời gian">
          {ANALYTICS_DAYS.map((d) => <button key={d} className={c.tab} aria-pressed={days === d} onClick={() => setDays(d)}>{`${d} ngày`}</button>)}
        </div>
        <div className={c.tabs} role="group" aria-label="Nền tảng">
          <button className={c.tab} aria-pressed={platform === ""} onClick={() => setPlatform("")}>Tất cả</button>
          {used.map((p) => (
            <button key={p} className={c.tab} aria-pressed={platform === p} onClick={() => setPlatform(p)}>
              <PlatformIcon platform={p} size={14} className={c.picon} />
              {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      {error && <div className={`${s.notice} ${s.err}`} role="alert">Không đọc được số liệu. Tải lại trang để thử lại.</div>}
      {posts === null ? !error && <Spinner /> : (
        <>
          <Block title="Hiệu quả bài đăng" hint="Tổng số liệu tới lần cập nhật gần nhất của các bài lên trong khoảng đã chọn. Bài chưa có số liệu không tính vào trung bình.">
            <div className={a.kpis}>
              <Kpi label="Lượt xem" value={num(t.views)} note={`${t.measured} trên ${t.posts} bài có lượt xem`} />
              <Kpi label="Lượt xem mỗi bài" value={num(t.avgViews)} note="Trung bình" />
              <Kpi label="Thích" value={num(t.likes)} />
              <Kpi label="Bình luận" value={num(t.comments)} />
              <Kpi label="Chia sẻ" value={num(t.shares)} />
              <Kpi label="Tỉ lệ tương tác" value={pct(t.engagement)} note="Thích, bình luận, chia sẻ / lượt xem" />
            </div>
          </Block>
          <Block title="Chất lượng đăng bài">
            <div className={a.kpis}>
              <Kpi label="Bài đã đăng" value={num(t.posts)} delta={fmtDelta(t.posts, r.prevPosts)} note={r.prevPosts ? "So với kỳ liền trước" : undefined} />
              <Kpi label="Bài lỗi" value={num(r.failed)} />
              <Kpi label="Tỉ lệ thành công" value={pct(r.successRate)} note="Đã đăng / (đã đăng + lỗi)" />
              <Kpi label="Độ trễ (trung vị)" value={minutes(r.medianDelay)} note="Giờ lên bài so với giờ hẹn" />
              <Kpi label="Quá giờ chưa đăng" value={num(r.overdue)} note="Hẹn đã qua hơn 1 giờ" />
            </div>
          </Block>
          <Block title={daily ? "Lượt xem theo ngày đăng bài" : "Lượt xem theo tuần đăng bài"} hint="Lượt xem của bài được tính vào ngày bài lên, không phải ngày người xem." empty={!t.views}>
            <Columns rows={dates} series={[{ label: "Lượt xem", of: (i) => r.timeline[i]!.views }]} />
          </Block>
          <Block title={daily ? "Đã đăng và lỗi theo ngày" : "Đã đăng và lỗi theo tuần"} empty={!t.posts && !r.failed}>
            <Columns rows={dates} series={[{ label: "Đã đăng", of: (i) => r.timeline[i]!.published }, { label: "Lỗi", of: (i) => r.timeline[i]!.failed }]} />
          </Block>
          <Block title="Theo nền tảng" empty={!r.platforms.length}>
            <Table
              head={["Nền tảng", "Đã đăng", "Lượt xem", "Lượt xem mỗi bài", "Thích", "Bình luận", "Tỉ lệ tương tác", "Lỗi", "Tỉ lệ thành công", "Phải thử lại"]}
              rows={r.platforms.map((x) => [<Name key="n" p={x.platform} />, num(x.posts), num(x.views), num(x.avgViews), num(x.likes), num(x.comments), pct(x.engagement), num(x.failed), pct(x.successRate), num(x.retried)])}
            />
          </Block>
          <Block title="Bài nhiều lượt xem nhất" empty={!r.top.length}>
            <Table
              head={["Video", "Nền tảng", "Ngày đăng", "Lượt xem", "Thích", "Bình luận", "Tỉ lệ tương tác"]}
              rows={r.top.map((p) => [
                <button key="t" className={`${s.link} ${a.post}`} onClick={() => onOpen(p.videoId)} data-i18n-skip>{p.videoTitle || p.title || "—"}</button>,
                <Name key="n" p={p.platform} />,
                dmy(new Date(Date.parse(p.publishedAt!) + 7 * 3600_000).toISOString()),
                num(p.stats?.views), num(p.stats?.likes), num(p.stats?.comments), pct(engagementOf([p])),
              ])}
            />
          </Block>
          <Block title="Giờ đăng và lượt xem" hint="Giờ Việt Nam, chỉ tính bài đã có số liệu. Dưới khoảng 20 bài mỗi khung giờ thì chưa nên kết luận." empty={!r.hours.length}>
            <Table head={["Khung giờ", "Bài", "Lượt xem mỗi bài (trung vị)", "Trung bình"]} rows={r.hours.map((h) => [h.hours, num(h.posts), num(h.median), num(h.avg)])} />
          </Block>
          {r.errors.length > 0 && (
            <Block title="Lỗi hay gặp nhất">
              <Table head={["Lỗi", "Nền tảng", "Bài", "Gần nhất"]} rows={r.errors.map((e) => [e.error || "—", <Name key="n" p={e.platform} />, num(e.posts), dmy(new Date(Date.parse(e.last) + 7 * 3600_000).toISOString())])} />
            </Block>
          )}
        </>
      )}
    </>
  );
}
