"use client";

import { PagedList } from "@/components/ui/Pager";
import Link from "next/link";
import { useState } from "react";
import type { Todo } from "@/lib/profit/todos";
import { splitTodos, useDoneTodos, writeDoneTodos } from "@/lib/profit/todos-done";
import { actionState, DEFAULT_MEASURE_DAYS, suggestedPriceRise, isMeasurable, MEASURE_DAYS, primaryOf, type ActionRow, type ActionState, type MeasureDays, type Snapshot } from "@/lib/profit/actions";
import { useActions } from "@/lib/profit/actions-api";
import { compact, count, dayText, pct, signed, vnd } from "./format";
import { ProductDetailModal } from "./ProductDetail";
import { ErrorBox, Loading, NoOrders } from "./Shared";
import { useProfitSummary } from "./useProfit";
import { PlatformLogo } from "./PlatformLogo";
import { WhatIfHost, type WhatIfPreset } from "./WhatIfDialog";
import styles from "./profit.module.css";

export function todoText(t: Todo): { title: string; detail: string; impact: string; action: string } {
  switch (t.kind) {
    case "missing_cost":
      return { title: `Nhập giá vốn cho ${count(t.amount ?? 0)} sản phẩm`, detail: `${count(t.orders ?? 0)} đơn chưa tính được lãi vì thiếu giá vốn. Nhập một lần, Cerno tính lại mọi đơn.`, impact: "Mở khóa số liệu lãi", action: "Nhập giá vốn" };
    case "loss_product":
      return {
        title: `${t.product} đang lỗ ${vnd(-(t.amount ?? 0) / Math.max(1, t.orders ?? 1))} mỗi đơn`,
        detail: `Giá bán trung bình ${vnd(t.avgPrice)}, giá hòa vốn ${vnd(t.breakEvenPrice)}. Tăng giá hoặc giảm voucher, quảng cáo cho sản phẩm này.`,
        impact: `Đang mất ${compact(-(t.amount ?? 0))}`,
        action: "Xem sản phẩm",
      };
    case "ads_product":
      return {
        title: `Giảm quảng cáo cho ${t.product}`,
        detail: `Quảng cáo ${vnd(t.adPerOrder)} mỗi đơn, bằng ${pct(t.adPerOrder && t.grossPerOrder ? t.adPerOrder / t.grossPerOrder : null, 0)} lãi trước quảng cáo (${vnd(t.grossPerOrder)} mỗi đơn).`,
        impact: `Quảng cáo ${compact(-(t.amount ?? 0))}`,
        action: "Xem sản phẩm",
      };
    case "returns":
      return { title: `Xem ${count(t.orders ?? 0)} đơn hoàn và hủy`, detail: "Giữ bằng chứng để khiếu nại đơn hoàn, tắt quảng cáo sớm cho đơn chưa chốt.", impact: `Đang mất ${compact(-(t.amount ?? 0))}`, action: "Xem đơn" };
    case "thin":
      return { title: `${count(t.orders ?? 0)} đơn lãi dưới 5%`, detail: "Bán thêm những đơn này gần như không có lãi. Xem lại giá bán, voucher và quảng cáo.", impact: "", action: "Xem đơn" };
  }
}

const PRI: Record<Todo["priority"], { label: string; cls: string }> = {
  data: { label: "Dữ liệu", cls: "bWarn" },
  high: { label: "Ưu tiên", cls: "bNeg" },
  medium: { label: "Nên làm", cls: "" },
};

const KIND_TITLE: Record<ActionRow["kind"], string> = {
  missing_cost: "Nhập giá vốn", loss_product: "Xử lý sản phẩm lỗ", ads_product: "Giảm quảng cáo", returns: "Giảm đơn hoàn và hủy", thin: "Nâng biên lãi các đơn lãi mỏng",
  whatif_price: "Đổi giá bán", whatif_cost: "Giá vốn mới", whatif_ads: "Đổi chi phí quảng cáo", vertical_todo: "Việc cần làm",
};

const signedPct = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

/** Mô tả ngắn một việc đã làm: loại việc, sản phẩm, thay đổi đã thử. */
export function actionTitle(a: ActionRow): string {
  const base = KIND_TITLE[a.kind];
  const who = a.subjectName ? `: ${a.subjectName}` : "";
  if (a.source === "whatif") {
    const parts: string[] = [];
    if (a.plan.deltaPct !== undefined) parts.push(`giá bán ${signedPct(a.plan.deltaPct)}`);
    if (a.plan.unitCost !== undefined) parts.push(`giá vốn ${vnd(a.plan.unitCost)}`);
    if (a.plan.adsDeltaPct !== undefined) parts.push(`quảng cáo ${signedPct(a.plan.adsDeltaPct)}`);
    return `${base}${who}${parts.length ? ` (${parts.join(", ")})` : ""}`;
  }
  return `${base}${who}`;
}

const STATE: Record<ActionState, { label: string; cls: string }> = {
  done: { label: "Đã xong", cls: "" },
  waiting: { label: "Đang theo dõi", cls: "bWarn" },
  better: { label: "Tốt hơn", cls: "bPos" },
  worse: { label: "Tệ hơn", cls: "bNeg" },
  same: { label: "Chưa thấy khác biệt rõ", cls: "" },
  insufficient: { label: "Chưa đủ dữ liệu", cls: "bWarn" },
};

const fmtMetric = (kind: ActionRow["kind"], v: number | null) => (v === null ? "—" : primaryOf(kind).unit === "rate" ? pct(v, 1) : vnd(v));

/** Dòng giải thích kết quả đo (chỉ so sánh trước/sau, không khẳng định nguyên nhân). */
export function resultLine(a: ActionRow): string {
  const st = actionState(a);
  const label = primaryOf(a.kind).metric === "profitPerOrder" ? "Lãi mỗi đơn" : primaryOf(a.kind).metric === "returnCancelRate" ? "Tỷ lệ đơn hoàn và hủy" : "Tỷ lệ đơn lãi mỏng";
  if (st === "done") return "Việc nhập dữ liệu, không có chỉ số để đo trước và sau.";
  if (st === "waiting") return `Cerno sẽ đo lại khi đủ ${a.measureDays} ngày sau khi làm (từ ${dayText(a.measureAfter)}) và có dữ liệu đơn mới.`;
  const j = a.result!.judgement;
  if (st === "insufficient") return `Chưa đủ đơn để so sánh (cần ít nhất 3 đơn ở mỗi khoảng ${a.measureDays} ngày trước và sau).`;
  return `${label}: ${fmtMetric(a.kind, j.before)} trước, ${fmtMetric(a.kind, j.after)} sau ${a.measureDays} ngày.`;
}

function Snap({ s }: { s: Snapshot }) {
  return <span className={styles.small}>{`${dayText(s.from)} – ${dayText(s.to)} · ${count(s.orders)} đơn`}</span>;
}

/** Trang Việc cần làm: gợi ý suy ra từ số liệu lãi từng đơn (không dùng AI), đánh dấu xong lưu trên máy chủ và Cerno đo lại kết quả sau vài ngày. */
export function TodosView() {
  const { data, error, loading, reload } = useProfitSummary({ ignorePeriod: true });
  const acts = useActions();
  const legacyDone = useDoneTodos();
  const [tab, setTab] = useState<"open" | "done">("open");
  /** Sản phẩm đang xem nhanh trong hộp thoại (khoá `ProductProfit.key`). */
  const [viewKey, setViewKey] = useState<string | null>(null);
  const [whatIf, setWhatIf] = useState<WhatIfPreset | null>(null);
  /** Việc đang mở khung "Đã xong": số ngày đo + ghi chú. */
  const [finishing, setFinishing] = useState<string | null>(null);
  const [days, setDays] = useState<MeasureDays>(DEFAULT_MEASURE_DAYS);
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorBox message={error} retry={reload} />;
  if (!data) return null;
  if (!data.source) return <NoOrders />;
  const todos = data.todos ?? [];
  const serverOn = !!acts.data?.available && !!acts.data?.editable;
  // Bảng việc đã làm dùng chung cho mọi subdomain: ở đây chỉ hiện việc bán hàng.
  const actions = (acts.data?.actions ?? []).filter((a) => a.kind !== "vertical_todo");
  const serverDone = new Map(actions.filter((a) => a.source === "todo" && a.todoKey).map((a) => [a.todoKey as string, a]));
  const doneIds = [...legacyDone, ...serverDone.keys()];
  const { open, closed } = splitTodos(todos, doneIds);
  const trackedWhatIf = actions.filter((a) => a.source === "whatif");
  const doneCount = closed.length + trackedWhatIf.length + [...serverDone.values()].filter((a) => !todos.some((t) => t.id === a.todoKey)).length;
  const products = data.summary?.products ?? [];

  async function finish(t: Todo) {
    setBusyId(t.id);
    setMessage("");
    try {
      await acts.add({
        source: "todo", todoKey: t.id, kind: t.kind,
        ...(t.key ? { subjectKey: t.key } : {}), ...(t.product ? { subjectName: t.product } : {}),
        ...(isMeasurable(t.kind) ? { days } : {}), ...(note.trim() ? { note: note.trim() } : {}),
      });
      setFinishing(null);
      setNote("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Không lưu được, thử lại sau.");
    } finally {
      setBusyId(null);
    }
  }

  function mark(t: Todo) {
    // Chưa chạy migration 0027 hoặc chỉ có quyền xem: quay về cách cũ (chỉ nhớ trong trình duyệt này).
    if (!serverOn) return writeDoneTodos([...legacyDone, t.id]);
    if (!isMeasurable(t.kind)) return void finish(t);
    setFinishing(finishing === t.id ? null : t.id);
    setMessage("");
  }

  async function unmark(t: Todo) {
    if (legacyDone.includes(t.id)) writeDoneTodos(legacyDone.filter((x) => x !== t.id));
    const a = serverDone.get(t.id);
    if (!a) return;
    setBusyId(t.id);
    try {
      await acts.remove(a.id);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Không xoá được, thử lại sau.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeAction(a: ActionRow) {
    setBusyId(a.id);
    setMessage("");
    try {
      await acts.remove(a.id);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Không xoá được, thử lại sau.");
    } finally {
      setBusyId(null);
    }
  }

  const row = (t: Todo, isDone: boolean) => {
    const x = todoText(t);
    const pri = PRI[t.priority];
    const prod = t.key ? products.find((p) => p.key === t.key) : undefined;
    return (
      <div key={t.id} className={`${styles.task} ${isDone ? styles.taskDone : ""}`}>
        <span className={`${styles.badge} ${pri.cls ? styles[pri.cls] : ""}`}>{pri.label}</span>
        <div>
          <b>{x.title}</b>
          {t.key && (
            <div className={styles.toolbar} style={{ marginTop: 4, gap: 6 }}>
              {t.sku && t.sku !== t.product && <span className={styles.small} data-i18n-skip>{`SKU ${t.sku}`}</span>}
              {(t.channels ?? []).map((c) => <PlatformLogo key={c} channel={c} />)}
            </div>
          )}
          <div className={styles.small} style={{ marginTop: 3, lineHeight: 1.5 }}>{x.detail}</div>
          {x.impact && <div className={styles.small} style={{ marginTop: 3 }}><b>{x.impact}</b></div>}
          {finishing === t.id && !isDone && (
            <div className={styles.stack} style={{ marginTop: 8 }}>
              <div className={styles.small}>Cerno sẽ so sánh lãi trước và sau hôm nay để bạn biết việc này có hiệu quả không.</div>
              <div className={styles.toolbar}>
                <span className={styles.small}>Đo lại sau</span>
                {MEASURE_DAYS.map((d) => <button key={d} type="button" className={`${styles.chip} ${days === d ? styles.chipOn : ""}`} onClick={() => setDays(d)}>{`${d} ngày`}</button>)}
              </div>
              <input className={styles.input} value={note} maxLength={300} placeholder="Bạn đã làm gì? (không bắt buộc)" aria-label="Ghi chú" onChange={(e) => setNote(e.target.value)} />
              <div className={styles.toolbar}>
                <button className={`${styles.btn} ${styles.primary}`} disabled={busyId === t.id} onClick={() => void finish(t)}>{busyId === t.id ? "Đang lưu…" : "Lưu và theo dõi"}</button>
                <button className={styles.btn} disabled={busyId === t.id} onClick={() => setFinishing(null)}>Hủy</button>
              </div>
            </div>
          )}
        </div>
        <div className={styles.toolbar}>
          {t.key ? (
            <button type="button" className={`${styles.btn} ${!isDone ? styles.primary : ""}`} onClick={() => setViewKey(t.key ?? null)}>{x.action}</button>
          ) : (
            <Link href={t.href} className={`${styles.btn} ${t.priority !== "medium" && !isDone ? styles.primary : ""}`}>{x.action}</Link>
          )}
          {!isDone && t.kind === "loss_product" && t.key && (
            <button type="button" className={styles.btn} onClick={() => setWhatIf({ key: t.key, deltaPct: suggestedPriceRise(prod?.avgPrice ?? t.avgPrice, prod?.breakEvenPrice ?? t.breakEvenPrice) })}>Thử xem nếu…</button>
          )}
          <button className={styles.btn} disabled={busyId === t.id} onClick={() => (isDone ? void unmark(t) : mark(t))}>{isDone ? "Bỏ đánh dấu" : "Đã xong"}</button>
        </div>
      </div>
    );
  };

  const actionRow = (a: ActionRow) => {
    const st = actionState(a);
    const s = STATE[st];
    const exp = a.expected?.profitPerOrder ?? null;
    return (
      <div key={a.id} className={styles.task}>
        <span className={`${styles.badge} ${s.cls ? styles[s.cls] : ""}`}>{s.label}</span>
        <div>
          <b data-i18n-skip>{actionTitle(a)}</b>
          <div className={styles.small} style={{ marginTop: 3 }}>{`Làm ngày ${dayText(a.doneOn)}`}</div>
          {a.note && <div className={styles.small} style={{ marginTop: 3 }} data-i18n-skip>{a.note}</div>}
          <div className={styles.small} style={{ marginTop: 3, lineHeight: 1.5 }}>{resultLine(a)}</div>
          {a.result && st !== "insufficient" && a.result.judgement.diff !== null && (
            <div className={styles.small} style={{ marginTop: 3 }}>
              <b className={st === "better" ? styles.pos : st === "worse" ? styles.neg : undefined}>
                {primaryOf(a.kind).unit === "rate" ? `${a.result.judgement.diff > 0 ? "+" : a.result.judgement.diff < 0 ? "-" : ""}${(Math.abs(a.result.judgement.diff) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} điểm %` : signed(a.result.judgement.diff)}
              </b>
              {a.source === "whatif" && exp !== null && <span>{` · dự kiến ${vnd(exp)} mỗi đơn khi thử`}</span>}
            </div>
          )}
          <div style={{ marginTop: 3 }}><Snap s={a.result ? a.result.after : a.baseline} /></div>
        </div>
        <div className={styles.toolbar}>
          {a.subjectKey && products.some((p) => p.key === a.subjectKey) && <button type="button" className={styles.btn} onClick={() => setViewKey(a.subjectKey)}>Xem sản phẩm</button>}
          {acts.data?.editable && <button className={styles.btn} disabled={busyId === a.id} onClick={() => void removeAction(a)}>Xóa</button>}
        </div>
      </div>
    );
  };

  const empty = todos.length === 0 && actions.length === 0;
  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <button type="button" className={`${styles.chip} ${tab === "open" ? styles.chipOn : ""}`} onClick={() => setTab("open")}>{`Cần làm (${open.length})`}</button>
        <button type="button" className={`${styles.chip} ${tab === "done" ? styles.chipOn : ""}`} onClick={() => setTab("done")}>{`Đã làm (${doneCount})`}</button>
        <button type="button" className={styles.btn} style={{ marginLeft: "auto" }} onClick={() => setWhatIf({})}>Thử thay đổi</button>
      </div>
      {message && <div className={styles.note} role="alert">{message}</div>}
      {acts.data && !acts.data.available && <div className={styles.note}>Cần chạy migration 0027_todo_actions.sql trên Supabase để lưu việc đã làm và đo kết quả. Hiện &quot;Đã xong&quot; chỉ lưu trong trình duyệt này.</div>}

      {tab === "open" && (
        empty ? (
          <div className={styles.empty}><b style={{ color: "var(--text)" }}>Chưa có việc gì cần làm</b><span>Không có sản phẩm lỗ, đơn thiếu giá vốn hay đơn hoàn đáng kể.</span></div>
        ) : open.length === 0 ? (
          <div className={styles.empty}><b style={{ color: "var(--text)" }}>Bạn đã xong hết các việc được gợi ý</b><span>Việc mới sẽ hiện ở đây khi số liệu có thay đổi. Xem kết quả các việc đã làm ở tab &quot;Đã làm&quot;.</span></div>
        ) : (
          <PagedList>{open.map((t) => row(t, false))}</PagedList>
        )
      )}

      {tab === "done" && (
        doneCount === 0 ? (
          <div className={styles.empty}><b style={{ color: "var(--text)" }}>Chưa có việc nào đã làm</b><span>Bấm &quot;Đã xong&quot; sau khi bạn xử lý một việc, hoặc dùng &quot;Thử thay đổi&quot; rồi theo dõi thay đổi bạn đã làm thật. Cerno sẽ đo lại sau vài ngày.</span></div>
        ) : (
          <PagedList>
            {actions.map(actionRow)}
            {closed.filter((t) => !serverDone.has(t.id)).map((t) => row(t, true))}
          </PagedList>
        )
      )}

      {viewKey && (() => {
        const p = products.find((x) => x.key === viewKey);
        return p ? <ProductDetailModal p={p} onClose={() => setViewKey(null)} /> : null;
      })()}
      {whatIf && <WhatIfHost products={products} preset={whatIf} onClose={() => setWhatIf(null)} />}
      <p className={styles.small}>Gợi ý được tính từ số liệu đơn hàng, chỉ tính những sản phẩm có từ 3 đơn trở lên. Kết quả đo chỉ là so sánh lãi trước và sau khi bạn làm, không chứng minh việc đó là nguyên nhân (mùa vụ, khuyến mãi cũng ảnh hưởng). Nếu vấn đề vẫn còn trong số liệu, bạn có thể bỏ đánh dấu để xem lại.</p>
    </div>
  );
}
