"use client";

import { PagedList } from "@/components/ui/Pager";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ErrorBox, Loading } from "@/components/profit/Shared";
import { dayText } from "@/components/profit/format";
import profitStyles from "@/components/profit/profit.module.css";
import type { ActionRow } from "@/lib/profit/actions";
import { refreshSidebar } from "@/lib/shell/use-sidebar";
import type { VTodo } from "@/lib/verticals/todos";
import type { VerticalId } from "@/lib/verticals/registry";
import { VERTICAL_TODO_PAGE, verticalTodoText } from "./todo-text";

interface Payload {
  todos: VTodo[];
  sources: { id: string; name: string; profile: string }[];
  actions: ActionRow[];
  editable: boolean;
  available: boolean;
}

const PRI: Record<VTodo["priority"], { label: string; cls: string }> = {
  data: { label: "Dữ liệu", cls: "bWarn" },
  high: { label: "Ưu tiên", cls: "bNeg" },
  medium: { label: "Nên làm", cls: "" },
  low: { label: "Cơ hội", cls: "bPos" },
};

/**
 * Trang Việc cần làm của subdomain quảng cáo / mạng xã hội / website: gợi ý suy ra từ chính báo cáo người dùng đã tải (không dùng AI).
 * "Đã xong" lưu ở máy chủ (bảng todo_actions, dùng chung API với trang bán hàng), có thể bỏ đánh dấu.
 */
export function VerticalTodosView({ vertical }: { vertical: Exclude<VerticalId, "ecom"> }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"open" | "done">("open");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const copy = VERTICAL_TODO_PAGE[vertical];

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/vertical/todos?vertical=${vertical}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error ?? "Không tải được việc cần làm.");
      else {
        setData(json as Payload);
        setError("");
      }
    } catch {
      setError("Lỗi mạng, thử lại sau.");
    }
  }, [vertical]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data && !error) return <Loading />;
  if (!data) return <ErrorBox message={error} retry={() => void load()} />;

  const done = new Map(data.actions.map((a) => [a.todoKey as string, a]));
  const open = data.todos.filter((t) => !done.has(t.id));
  const canMark = data.editable && data.available;

  async function mark(t: VTodo) {
    setBusy(t.id);
    setMessage("");
    try {
      const res = await fetch("/api/profit/actions", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: "todo", kind: "vertical_todo", todoKey: t.id, subjectName: verticalTodoText(t).title.slice(0, 200) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Không lưu được, thử lại sau.");
      await load();
      void refreshSidebar();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Không lưu được, thử lại sau.");
    } finally {
      setBusy(null);
    }
  }

  async function unmark(a: ActionRow) {
    setBusy(a.id);
    setMessage("");
    try {
      const res = await fetch(`/api/profit/actions?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Không xoá được, thử lại sau.");
      await load();
      void refreshSidebar();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Không xoá được, thử lại sau.");
    } finally {
      setBusy(null);
    }
  }

  const styles = profitStyles;
  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <button type="button" className={`${styles.chip} ${tab === "open" ? styles.chipOn : ""}`} onClick={() => setTab("open")}>{`Cần làm (${open.length})`}</button>
        <button type="button" className={`${styles.chip} ${tab === "done" ? styles.chipOn : ""}`} onClick={() => setTab("done")}>{`Đã làm (${data.actions.length})`}</button>
        {data.sources.length > 0 && <span className={styles.small} style={{ marginLeft: "auto" }} data-i18n-skip>{data.sources.map((s) => s.name).join(" · ")}</span>}
      </div>
      {message && <div className={styles.note} role="alert">{message}</div>}
      {!data.available && <div className={styles.note}>Cần chạy migration 0027_todo_actions.sql trên Supabase để lưu việc đã làm.</div>}

      {tab === "open" && (
        open.length === 0 ? (
          <div className={styles.empty}><b style={{ color: "var(--text)" }}>{data.todos.length === 0 ? copy.empty : "Bạn đã xong hết các việc được gợi ý"}</b><span>Việc mới sẽ hiện ở đây khi bạn tải báo cáo mới.</span></div>
        ) : (
          <PagedList>
          {open.map((t) => {
            const x = verticalTodoText(t);
            const pri = PRI[t.priority];
            return (
              <div key={t.id} className={styles.task}>
                <span className={`${styles.badge} ${pri.cls ? styles[pri.cls] : ""}`}>{pri.label}</span>
                <div>
                  <b>{x.title}</b>
                  <div className={styles.small} style={{ marginTop: 3, lineHeight: 1.5 }}>{x.detail}</div>
                </div>
                <div className={styles.toolbar}>
                  <Link href={t.href} className={`${styles.btn} ${t.priority === "high" || t.priority === "data" ? styles.primary : ""}`}>{x.action}</Link>
                  {canMark && t.kind !== "connect_data" && <button className={styles.btn} disabled={busy === t.id} onClick={() => void mark(t)}>Đã xong</button>}
                </div>
              </div>
            );
          })}
          </PagedList>
        )
      )}

      {tab === "done" && (
        data.actions.length === 0 ? (
          <div className={styles.empty}><b style={{ color: "var(--text)" }}>Chưa có việc nào đã làm</b><span>Bấm &quot;Đã xong&quot; sau khi bạn xử lý một việc.</span></div>
        ) : (
          <PagedList>
          {data.actions.map((a) => (
            <div key={a.id} className={`${styles.task} ${styles.taskDone}`}>
              <span className={styles.badge}>Đã xong</span>
              <div>
                <b data-i18n-skip>{a.subjectName}</b>
                <div className={styles.small} style={{ marginTop: 3 }}>{`Làm ngày ${dayText(a.doneOn)}`}</div>
              </div>
              <div className={styles.toolbar}>
                {data.editable && <button className={styles.btn} disabled={busy === a.id} onClick={() => void unmark(a)}>Bỏ đánh dấu</button>}
              </div>
            </div>
          ))}
          </PagedList>
        )
      )}
      <p className={styles.small}>Gợi ý được tính từ báo cáo bạn đã tải, so tuần mới nhất với tuần trước đó trong dữ liệu. Nếu vấn đề vẫn còn khi bạn tải báo cáo mới, việc sẽ hiện lại.</p>
    </div>
  );
}
