import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ColumnInfo } from "@dashboard/schema";
import { bestProfile, computeSourceTodos, connectDataTodo, mergeTodos, type VTodo } from "@/lib/verticals/todos";
import type { VerticalId } from "@/lib/verticals/registry";
import { todayVn } from "./alerts/windows";
import { getSourceMeta, getSourceRows } from "./row-cache";

/**
 * Việc cần làm của subdomain quảng cáo / mạng xã hội / website: đọc các nguồn dữ liệu của workspace (qua RLS), nguồn nào có cột khớp
 * một hồ sơ của vertical thì tính việc từ dữ liệu của nó (lib/verticals/todos). Nguồn đơn hàng của bán hàng không tham gia.
 */
export interface VerticalTodoResult {
  todos: VTodo[];
  /** Nguồn đã nhận ra (để giao diện nói "đang dựa trên báo cáo nào"). */
  sources: { id: string; name: string; profile: string }[];
}

const MAX_SOURCES = 6;
const memo = new Map<string, { todos: VTodo[] }>();

export async function loadVerticalTodos(db: SupabaseClient, workspaceId: string, vertical: VerticalId, now: Date = new Date()): Promise<VerticalTodoResult> {
  const { data } = await db.from("data_sources").select("id, name, sheet_name, spreadsheet_id, columns, row_count").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(40);
  const found: VerticalTodoResult["sources"] = [];
  const lists: VTodo[][] = [];
  const today = todayVn(now);
  for (const r of data ?? []) {
    if (found.length >= MAX_SOURCES) break;
    if ((r.spreadsheet_id as string | null) === "upload:orders" || !Array.isArray(r.columns)) continue;
    const match = bestProfile(vertical, r.columns as ColumnInfo[]);
    if (!match) continue;
    const id = r.id as string;
    try {
      const meta = await getSourceMeta(id);
      if (!meta || meta.workspaceId !== workspaceId) continue;
      // Kết quả nhớ theo phiên bản dữ liệu và ngày: cùng dữ liệu trong cùng ngày thì không tính lại.
      const key = `${id}|${meta.version}|${today}|${vertical}`;
      let hit = memo.get(key);
      if (!hit) {
        hit = { todos: computeSourceTodos(match.profile, await getSourceRows(id, meta), match.map, today) };
        for (const k of memo.keys()) if (k.startsWith(`${id}|`)) memo.delete(k);
        memo.set(key, hit);
        if (memo.size > 100) memo.delete(memo.keys().next().value as string);
      }
      lists.push(hit.todos);
      found.push({ id, name: ((r.name as string | null) ?? (r.sheet_name as string | null) ?? "Nguồn dữ liệu").trim(), profile: match.profile.id });
    } catch (e) {
      console.error("[vertical-todos] source failed", e instanceof Error ? e.message : e);
    }
  }
  if (found.length === 0) return { todos: [connectDataTodo(vertical)], sources: [] };
  return { todos: mergeTodos(lists), sources: found };
}
