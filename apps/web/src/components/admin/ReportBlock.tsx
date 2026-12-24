import type { CSSProperties } from "react";
import Link from "next/link";
import { fmtDelta, fmtNum, fmtVnd } from "@/lib/admin/format";
import { CODE_LABEL, pivotCohort, type Fmt, type ReportBlock, type ReportCol, type Row } from "@/lib/admin/reports";
import { Kpi } from "./ui";
import { Icon } from "./icons";
import s from "./admin.module.css";
import r from "./reports.module.css";

const dec = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const RIGHT = new Set<Fmt>(["num", "vnd", "pct", "hours", "minutes", "score"]);

function show(v: unknown, fmt: Fmt = "text"): string {
  if (v === null || v === undefined) return "—";
  if (fmt === "label") return CODE_LABEL[String(v)] ?? String(v);
  if (fmt === "date") return String(v).split("-").reverse().join("/");
  if (fmt === "text") return typeof v === "number" ? dec(v) : String(v);
  const n = Number(v);
  if (fmt === "vnd") return fmtVnd(n);
  if (fmt === "score") return dec(n);
  if (fmt === "pct") return `${dec(n)}%`;
  if (fmt === "hours") return n >= 48 ? `${dec(n / 24)} ngày` : `${dec(n)} giờ`;
  if (fmt === "minutes") return n >= 120 ? `${dec(n / 60)} giờ` : `${dec(n)} phút`;
  return fmtNum(n);
}

export function ReportBlockView({ block: b, rows, sqlHref }: { block: ReportBlock; rows: Row[] | null; sqlHref: string | null }) {
  const empty = !rows?.length || (b.kind === "columns" && rows.every((x) => b.cols.slice(1).every((c) => !Number(x[c.key]))));
  return (
    <section className={s.section}>
      <div>
        <div className={s.sectionHead}>
          <h2>{b.title}</h2>
          {sqlHref ? <Link href={sqlHref} className={r.sql}><Icon name="code" />Mở trong SQL</Link> : null}
        </div>
        {b.hint ? <p className={r.hint}>{b.hint}</p> : null}
      </div>
      {!rows ? <div className={`${s.card} ${s.empty}`}>Không đọc được số liệu. Tải lại trang để thử lại.</div>
        : empty ? <div className={`${s.card} ${s.empty}`}>Chưa có dữ liệu trong khoảng này</div>
        : b.kind === "kpis" ? <Kpis cols={b.cols} row={rows[0]!} />
        : b.kind === "funnel" ? <Funnel rows={rows} />
        : b.kind === "cohort" ? <Cohort rows={rows} />
        : b.kind === "columns" ? <Columns cols={b.cols} rows={rows} />
        : <Table cols={b.cols} rows={rows} />}
    </section>
  );
}

function Kpis({ cols, row }: { cols: ReportCol[]; row: Row }) {
  return (
    <div className={s.grid}>
      {cols.map((c) => <Kpi key={c.key} label={c.label} value={show(row[c.key], c.fmt)} note={c.note ?? (c.prev ? "So với kỳ liền trước" : undefined)} delta={c.prev ? fmtDelta(Number(row[c.key]), Number(row[c.prev])) : null} />)}
    </div>
  );
}

function Table({ cols, rows }: { cols: ReportCol[]; rows: Row[] }) {
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead><tr>{cols.map((c) => <th key={c.key} className={RIGHT.has(c.fmt ?? "text") ? s.num : ""}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={i}>{cols.map((c) => <td key={c.key} className={RIGHT.has(c.fmt ?? "text") ? s.num : ""}>{show(x[c.key], c.fmt)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Funnel({ rows }: { rows: Row[] }) {
  const n = rows.map((x) => Number(x.users));
  const rate = (a: number, b: number) => (b ? `${dec((a / b) * 100)}%` : "—");
  return (
    <div className={s.tableWrap}>
      <table className={`${s.table} ${r.funnel}`}>
        <thead><tr><th>Bước</th><th aria-hidden /><th className={s.num}>Người</th><th className={s.num}>So với đăng ký</th><th className={s.num}>Qua từ bước trước</th><th className={s.num}>Thời gian từ lúc đăng ký (trung vị)</th></tr></thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={i}>
              <td>{show(x.step, "label")}</td>
              <td className={r.track}><div style={{ width: `${n[0] ? (n[i]! / n[0]) * 100 : 0}%` }} /></td>
              <td className={s.num}><b>{fmtNum(n[i]!)}</b></td>
              <td className={s.num}>{rate(n[i]!, n[0]!)}</td>
              <td className={s.num}>{i ? rate(n[i]!, n[i - 1]!) : "—"}</td>
              <td className={s.num}>{i ? show(x.median_hours, "hours") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cohort({ rows }: { rows: Row[] }) {
  const data = pivotCohort(rows);
  return (
    <div className={s.tableWrap}>
      <table className={`${s.table} ${r.cohort}`}>
        <thead><tr><th>Tuần đăng ký</th><th className={s.num}>Người</th>{data[0]!.cells.map((_, i) => <th key={i}>{`Tuần ${i}`}</th>)}</tr></thead>
        <tbody>
          {data.map((c) => (
            <tr key={c.cohort}>
              <td>{show(c.cohort, "date")}</td>
              <td className={s.num}>{c.size}</td>
              {c.cells.map((n, i) => {
                const p = n === null ? 0 : Math.round((n / c.size) * 100);
                return <td key={i} title={n === null ? undefined : `${n} / ${c.size}`} style={{ "--heat": `${p * 0.55}%` } as CSSProperties}>{n === null ? "" : <span>{p}%</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Mốc trục đẹp gần nhất phía trên giá trị lớn nhất (1, 2, 5 × 10^k), chẵn để mốc giữa vẫn là số nguyên. */
function niceMax(v: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(2, v)));
  return Math.max(2, [1, 2, 4, 6, 8, 10].map((m) => m * p).find((x) => x >= v)!);
}

/** Cột theo thời gian, một trục. Rê chuột hoặc Tab vào từng mốc để xem số; bảng số nằm ngay dưới. */
function Columns({ cols, rows }: { cols: ReportCol[]; rows: Row[] }) {
  const [x, ...series] = cols as [ReportCol, ...ReportCol[]];
  const max = niceMax(Math.max(...rows.flatMap((row) => series.map((c) => Number(row[c.key])))));
  const every = Math.ceil(rows.length / 9);
  const tick = (v: unknown) => (x.fmt === "date" ? String(v).slice(5).split("-").reverse().join("/") : String(v));
  return (
    <div className={s.card}>
      {series.length > 1 ? <div className={r.legend}>{series.map((c, i) => <span key={c.key}><i data-n={i} />{c.label}</span>)}</div> : null}
      <div className={r.plot}>
        <div className={r.axis} aria-hidden>{[max, max / 2, 0].map((v) => <span key={v}>{show(v, series[0]!.fmt)}</span>)}</div>
        <div className={r.bars}>
          {rows.map((row, i) => (
            <div key={i} className={r.slot} tabIndex={0} data-edge={i < rows.length * 0.2 ? "start" : i > rows.length * 0.8 ? "end" : undefined}>
              {series.map((c, n) => <i key={c.key} data-n={n} style={{ height: `${(Number(row[c.key]) / max) * 100}%` }} />)}
              {i % every === 0 ? <small data-i18n-skip>{tick(row[x.key])}</small> : null}
              <div className={r.tip}>
                <b data-i18n-skip>{show(row[x.key], x.fmt)}</b>
                {series.map((c, n) => <span key={c.key}><i data-n={n} /><span>{c.label}</span><em>{show(row[c.key], c.fmt)}</em></span>)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <details className={r.data}><summary>Xem bảng số</summary><Table cols={cols} rows={rows} /></details>
    </div>
  );
}
