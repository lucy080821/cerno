"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/DialogProvider";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { fmtDateTime, fmtNum } from "@/lib/admin/format";
import { ROLE_LABEL, type AdminRole } from "@/lib/admin/roles";
import { exportTable, MAX_ROWS, numericColumns, type SqlQuery, type SqlResult, type SqlRun, type SqlTable } from "@/lib/admin/sql";
import { buildCsv, buildXlsx } from "@/lib/samples/xlsx";
import { Icon } from "./icons";
import { insertText, SqlEditor } from "./SqlEditor";
import { RelationList, RelationMap } from "./SqlRelations";
import q from "./sql.module.css";

const SqlChart = dynamic(() => import("./SqlChart").then((m) => m.SqlChart), { ssr: false });

interface Tab { id: string; name: string; sql: string; savedId?: string }
/** `sql` = câu đã thực sự chạy (có thể là phần bôi đen), để nhật ký xuất file ghi đúng. */
interface Outcome { running?: boolean; result?: SqlResult; sql?: string; error?: string; detail?: string }
type Side = "tables" | "relations" | "saved" | "history";

const SIDES: { key: Side; label: string; icon: string }[] = [
  { key: "tables", label: "Bảng", icon: "table" },
  { key: "relations", label: "Quan hệ", icon: "relation" },
  { key: "saved", label: "Đã lưu", icon: "bookmark" },
  { key: "history", label: "Lịch sử", icon: "clock" },
];
const DRAFT = "cerno-admin-sql-tabs";
const PAGE = 100;
/** Chiều cao mặc định của ô soạn (%), khớp `--split` ở sql.module.css. */
const SPLIT = 42;
const newTab = (sql = "", name = "Truy vấn mới", savedId?: string): Tab => ({ id: crypto.randomUUID(), name, sql, savedId });
const FIRST: Tab = { id: "first", name: "Truy vấn mới", sql: "select platform, status, count(*) as so_bai\nfrom posts\ngroup by 1, 2\norder by 3 desc" };

async function send(method: string, url: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return { ok: res.ok, data: (await res.json().catch(() => ({ error: "Máy chủ không phản hồi đúng. Thử lại." }))) as Record<string, unknown> };
  } catch {
    return { ok: false, data: { error: "Không kết nối được máy chủ." } };
  }
}

/** `initial` = câu của một khối báo cáo, mở từ nút "Mở trong SQL". */
export function SqlWorkbench({ initial, tables, queries, runs, userId, role, isOwner }: { initial: { name: string; sql: string } | null; tables: SqlTable[] | null; queries: SqlQuery[]; runs: SqlRun[]; userId: string; role: AdminRole; isOwner: boolean }) {
  const dialog = useDialog();
  const router = useRouter();
  const [tabs, setTabs] = useState<Tab[]>([FIRST]);
  const [active, setActive] = useState(FIRST.id);
  const [out, setOut] = useState<Record<string, Outcome>>({});
  const [side, setSide] = useState<Side>("tables");
  const [find, setFind] = useState("");
  const [view, setView] = useState<"table" | "chart">("table");
  const area = useRef<HTMLTextAreaElement>(null);
  const main = useRef<HTMLElement>(null);
  const sep = useRef<HTMLDivElement>(null);
  const grab = useRef<{ y: number; pct: number } | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);

  const [table, setTable] = useState<string | null>(null);

  // Bản nháp các tab nằm ở trình duyệt (chỉ câu SQL, không có kết quả) để tải lại trang không mất.
  useEffect(() => {
    let list = [FIRST];
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT) ?? "null") as Tab[] | null;
      if (Array.isArray(saved) && saved[0]?.id && saved.every((t) => typeof t.sql === "string" && typeof t.name === "string")) {
        list = saved;
      }
    } catch {
      /* bản nháp hỏng thì bỏ qua */
    }
    let on = list[0]!;
    if (initial) {
      on = list.find((t) => t.sql === initial.sql) ?? newTab(initial.sql, initial.name);
      if (!list.includes(on)) list = [...list, on];
      window.history.replaceState(null, "", "/admin/sql"); // tải lại trang không mở thêm tab
    }
    setTabs(list);
    setActive(on.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy lúc mở trang
  }, []);
  useEffect(() => {
    if (loaded.current) localStorage.setItem(DRAFT, JSON.stringify(tabs));
    loaded.current = true;
  }, [tabs]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tab = tabs.find((t) => t.id === active) ?? tabs[0]!;
  const cur = out[tab.id] ?? {};
  const saved = queries.find((x) => x.id === tab.savedId);
  const patch = (id: string, p: Partial<Tab>) => setTabs((ts) => ts.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const open = (t: Tab) => {
    if (side === "relations") setSide("tables");
    setTabs((ts) => [...ts, t]);
    setActive(t.id);
  };
  const close = (id: string) => {
    const at = tabs.findIndex((t) => t.id === id);
    const rest = tabs.filter((t) => t.id !== id);
    const next = rest.length ? rest : [newTab()];
    setTabs(next);
    if (id === active || !rest.length) setActive(next[Math.min(at, next.length - 1)]!.id);
    setOut(({ [id]: _gone, ...o }) => o);
  };

  const run = useCallback(async () => {
    const el = area.current;
    const picked = el ? el.value.slice(el.selectionStart, el.selectionEnd).trim() : "";
    const sql = picked || tab.sql.trim();
    if (!sql || cur.running) return;
    setOut((o) => ({ ...o, [tab.id]: { running: true } }));
    const { ok, data } = await send("POST", "/api/admin/sql", { sql });
    setOut((o) => ({ ...o, [tab.id]: ok ? { result: data as unknown as SqlResult, sql } : { error: String(data.error ?? "Lỗi không rõ."), detail: data.detail as string | undefined } }));
    router.refresh();
  }, [tab.id, tab.sql, cur.running, router]);

  const save = async () => {
    const mine = saved && (saved.created_by === userId || isOwner);
    const name = mine ? saved.name : (await dialog.prompt({ title: "Lưu truy vấn", label: "Tên truy vấn", defaultValue: saved?.name ?? "", confirmText: "Lưu", maxLength: 120, validate: (v) => (v.trim() ? null : "Nhập tên truy vấn.") }))?.trim();
    if (!name) return;
    const { ok, data } = await send("POST", "/api/admin/sql/queries", { id: mine ? saved.id : undefined, name, sql: tab.sql });
    if (!ok) return void dialog.alert({ title: "Không lưu được", message: String(data.error) });
    patch(tab.id, { name, savedId: String(data.id) });
    setSide("saved");
    router.refresh();
  };
  const remove = async (x: SqlQuery) => {
    if (!(await dialog.confirm({ title: "Xoá truy vấn đã lưu?", message: x.name, confirmText: "Xoá", tone: "danger" }))) return;
    const { ok, data } = await send("DELETE", `/api/admin/sql/queries?id=${x.id}`);
    if (!ok) return void dialog.alert({ title: "Không xoá được", message: String(data.error) });
    router.refresh();
  };
  const download = async (format: "csv" | "xlsx") => {
    if (!cur.result) return;
    const { columns, rows } = cur.result;
    const { ok, data } = await send("POST", "/api/admin/sql/export", { format, rows: rows.length, sql: cur.sql });
    if (!ok) return void dialog.alert({ title: "Không xuất được", message: String(data.error) });
    const table = exportTable(columns, rows, format === "csv");
    const bytes = format === "csv" ? buildCsv(table) : buildXlsx([{ name: "Ket qua", rows: table, header: true }]);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
    const a = document.createElement("a");
    a.href = url;
    a.download = `cerno-sql-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Chiều cao ô soạn theo % khung, ghi thẳng vào biến CSS để kéo không vẽ lại bảng kết quả. */
  const split = (pct: number) => {
    const v = Math.min(95, Math.max(5, pct));
    main.current?.style.setProperty("--split", `${v}%`);
    sep.current?.setAttribute("aria-valuenow", String(Math.round(v)));
  };
  const splitNow = () => {
    const top = sep.current?.previousElementSibling?.getBoundingClientRect().height ?? 0;
    return (top / (main.current?.getBoundingClientRect().height || 1)) * 100;
  };
  const dragSplit = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as Element).closest("button")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      grab.current = { y: e.clientY, pct: splitNow() };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!grab.current || !main.current) return;
      split(grab.current.pct + ((e.clientY - grab.current.y) / main.current.getBoundingClientRect().height) * 100);
    },
    onLostPointerCapture: () => { grab.current = null; },
  };

  const needle = find.trim().toLowerCase();
  const has = (...v: (string | null)[]) => !needle || v.some((x) => x?.toLowerCase().includes(needle));
  const shownTables = (tables ?? []).filter((t) => has(t.name, ...t.columns.map((c) => c.name)));
  const shownQueries = queries.filter((x) => has(x.name, x.sql));
  const shownRuns = runs.filter((x) => has(x.sql, x.actor_email));

  return (
    <>
      <aside className={q.explorer}>
        <div className={q.searchRow}>
          <Icon name="search" />
          <input ref={search} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Tìm" aria-label="Tìm trong danh sách" />
          <kbd data-i18n-skip>Ctrl K</kbd>
        </div>
        <div className={q.seg} role="tablist" aria-label="Danh sách">
          {SIDES.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={side === x.key} aria-label={x.label} title={x.label} className={side === x.key ? q.segOn : ""} onClick={() => setSide(x.key)}>
              <Icon name={x.icon} />
              {side === x.key ? <span>{x.label}</span> : null}
            </button>
          ))}
        </div>
        <div className={q.list} key={side}>
          {side === "tables" ? (
            tables === null ? <p className={q.empty}>Chưa đọc được danh sách bảng. Kiểm tra migration 0054_admin_sql.sql đã chạy chưa.</p>
              : shownTables.length ? shownTables.map((t) => (
                <details key={t.name} className={q.group}>
                  <summary>
                    <Icon name="chevron" />
                    <b data-i18n-skip>{t.name}</b>
                    <button type="button" title="Mở 100 dòng trong tab mới" aria-label={`Mở 100 dòng của ${t.name}`} onClick={(e) => { e.preventDefault(); open(newTab(`select *\nfrom ${t.name}\nlimit 100`, t.name)); }}><Icon name="plus" /></button>
                  </summary>
                  {t.columns.map((c) => (
                    <button key={c.name} type="button" className={q.column} data-i18n-skip onClick={() => area.current && insertText(area.current, c.name)}>
                      <span>{c.name}</span><small>{c.type.replace("timestamp with time zone", "timestamptz")}</small>
                    </button>
                  ))}
                </details>
              )) : <p className={q.empty}>Không tìm thấy</p>
          ) : side === "relations" ? (
            shownTables.length ? <RelationList tables={shownTables} active={table} onPick={setTable} onOpen={(name, sql) => open(newTab(sql, name))} /> : <p className={q.empty}>Không tìm thấy</p>
          ) : side === "saved" ? (
            shownQueries.length ? shownQueries.map((x) => (
              <div key={x.id} className={`${q.item} ${x.id === tab.savedId ? q.itemOn : ""}`}>
                <button type="button" data-i18n-skip onClick={() => { const at = tabs.find((t) => t.savedId === x.id); if (at) setActive(at.id); else open(newTab(x.sql, x.name, x.id)); }}>
                  <Icon name="file" /><span><b>{x.name}</b><small>{x.created_by_email ?? "—"}</small></span>
                </button>
                {x.created_by === userId || isOwner ? <button type="button" className={q.mini} title="Xoá" aria-label="Xoá" onClick={() => remove(x)}><Icon name="close" /></button> : null}
              </div>
            )) : <p className={q.empty}>{needle ? "Không tìm thấy" : "Chưa có truy vấn nào được lưu. Bấm Lưu để cả nhóm dùng chung."}</p>
          ) : shownRuns.length ? shownRuns.map((x) => (
            <div key={x.id} className={q.item}>
              <button type="button" title={x.error ?? undefined} onClick={() => open(newTab(x.sql))}>
                <i className={x.status === "ok" ? q.dotOk : x.status === "error" ? q.dotBad : q.dot} role="img" aria-label={x.status === "ok" ? "Thành công" : x.status === "error" ? "Lỗi" : "Chưa xong"} />
                <span><b className={q.mono} data-i18n-skip>{x.sql.replace(/\s+/g, " ").slice(0, 120)}</b>
                  <small>{fmtDateTime(x.created_at)}{x.status === "ok" ? <> · <span>{`${fmtNum(x.row_count ?? 0)} dòng`}</span> · {x.ms} ms</> : null}</small>
                  {isOwner ? <small data-i18n-skip>{x.actor_email}</small> : null}
                </span>
              </button>
            </div>
          )) : <p className={q.empty}>{needle ? "Không tìm thấy" : "Chưa chạy câu nào"}</p>}
        </div>
      </aside>

      <main ref={main} className={q.main}>
        <header className={q.toolbar}>
          <button type="button" className={q.run} onClick={run} disabled={side === "relations" || cur.running || !tab.sql.trim()} title="Ctrl + Enter. Bôi đen để chỉ chạy phần đó."><Icon name="play" />{cur.running ? "Đang chạy…" : "Chạy"}</button>
          <button type="button" className={q.tool} onClick={save} disabled={side === "relations" || !tab.sql.trim()}><Icon name="bookmark" />Lưu</button>
          <span className={q.grow} />
          <LangSwitch />
        </header>
        {side === "relations" ? <RelationMap tables={tables ?? []} active={table} onPick={setTable} /> : <>
        <div className={q.tabs}>
          {tabs.map((t) => (
            <div key={t.id} className={`${q.tab} ${t.id === tab.id ? q.tabOn : ""}`}>
              <button type="button" aria-current={t.id === tab.id} onClick={() => setActive(t.id)}><Icon name="file" />{t.savedId ? <span data-i18n-skip>{t.name}</span> : <span>{t.name}</span>}</button>
              <button type="button" className={q.mini} title="Đóng tab" aria-label="Đóng tab" onClick={() => close(t.id)}><Icon name="close" /></button>
            </div>
          ))}
          <button type="button" className={q.add} title="Tab mới" aria-label="Tab mới" onClick={() => open(newTab())}><Icon name="plus" /></button>
        </div>
        <div className={q.editor}><SqlEditor key={tab.id} value={tab.sql} tables={tables ?? []} onChange={(sql) => patch(tab.id, { sql })} onRun={run} areaRef={area} /></div>
        <div
          ref={sep}
          className={q.split}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Kéo để đổi chiều cao ô soạn"
          aria-valuenow={SPLIT}
          aria-valuemin={5}
          aria-valuemax={95}
          tabIndex={0}
          title="Kéo để đổi chiều cao (bấm đúp để đặt lại)"
          {...dragSplit}
          onDoubleClick={() => split(SPLIT)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            split(splitNow() + (e.key === "ArrowUp" ? -5 : 5));
          }}
        />
        <section className={q.result} aria-label="Kết quả" aria-live="polite" aria-busy={cur.running}>
          <div className={q.resultBar} {...dragSplit}>
            {(["table", "chart"] as const).map((v) => (
              <button key={v} type="button" className={`${q.tool} ${view === v ? q.toolOn : ""}`} aria-pressed={view === v} onClick={() => setView(v)}><Icon name={v} />{v === "table" ? "Kết quả" : "Biểu đồ"}</button>
            ))}
            <span className={q.grow} />
            <button type="button" className={q.tool} disabled={!cur.result?.rows.length} onClick={() => download("csv")}><Icon name="download" />CSV</button>
            <button type="button" className={q.tool} disabled={!cur.result?.rows.length} onClick={() => download("xlsx")}><Icon name="download" />Excel</button>
          </div>
          <div className={q.resultBody}>
            {cur.running ? <p className={q.empty}>Đang chạy…</p>
              : cur.error ? <div className={q.error} role="alert"><b>{cur.error}</b>{cur.detail ? <pre data-i18n-skip>{cur.detail}</pre> : null}</div>
              : !cur.result ? <p className={q.empty}>Bấm Chạy hoặc Ctrl + Enter để xem kết quả.</p>
              : !cur.result.rows.length ? <p className={q.empty}>Câu truy vấn chạy xong nhưng không có dòng nào.</p>
              : view === "chart" ? <SqlChart key={`${tab.id}-${cur.result.ms}-${cur.sql}`} result={cur.result} />
              : <ResultTable key={tab.id} result={cur.result} />}
          </div>
        </section>
        </>}
      </main>

      <footer className={q.status}>
        <span><Icon name="db" /><span data-i18n-skip>analytics</span></span>
        <span><Icon name="shield" />Chỉ đọc, đã che dữ liệu cá nhân</span>
        <span><Icon name="clock" />Giờ Việt Nam</span>
        <span className={q.grow} />
        {cur.result ? <span>{`${fmtNum(cur.result.rows.length)} dòng`}</span> : null}
        {cur.result?.truncated ? <span className={q.warn}>{`Đã cắt bớt (tối đa ${fmtNum(MAX_ROWS)} dòng hoặc 4 MB)`}</span> : null}
        {cur.result ? <span data-i18n-skip>{cur.result.ms} ms</span> : null}
        <span>{ROLE_LABEL[role]}</span>
      </footer>
    </>
  );
}

function ResultTable({ result }: { result: SqlResult }) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [result]);
  const nums = new Set(numericColumns(result.columns, result.rows));
  const pages = Math.ceil(result.rows.length / PAGE);
  return (
    <>
      <div className={q.tableScroll} tabIndex={0} role="region" aria-label="Bảng kết quả">
        <table className={q.table} data-i18n-skip>
          <thead><tr><th aria-label="#" />{result.columns.map((c, i) => <th key={i} className={nums.has(i) ? q.num : ""}>{c}</th>)}</tr></thead>
          <tbody>
            {result.rows.slice(page * PAGE, (page + 1) * PAGE).map((r, i) => (
              <tr key={i}>
                <td>{page * PAGE + i + 1}</td>
                {r.map((v, j) => {
                  const text = v === null ? "null" : typeof v === "object" ? JSON.stringify(v) : String(v);
                  return <td key={j} title={text.length > 40 ? text.slice(0, 2000) : undefined} className={v === null ? q.nil : nums.has(j) ? q.num : ""}>{text.slice(0, 300)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className={q.pager}>
          <button type="button" className={q.tool} disabled={!page} onClick={() => setPage(page - 1)}>Trước</button>
          <span data-i18n-skip>{page + 1} / {pages}</span>
          <button type="button" className={q.tool} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Sau</button>
        </div>
      ) : null}
    </>
  );
}
