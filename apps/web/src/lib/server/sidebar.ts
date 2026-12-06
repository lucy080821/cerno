import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_SOURCES_PER_WORKSPACE, PLAN_LIMITS } from "@/lib/limits";
import { effectivePlan, type Plan } from "@/lib/plan";
import { buildTodos } from "@/lib/profit/todos";
import { channelLine, shopName } from "@/lib/shell/sidebar";
import { computeProfitFor, findOrdersSource } from "./profit";
import { doneTodoKeys } from "./profit-actions";
import { loadVerticalTodos } from "./vertical-todos";
import type { VerticalId } from "@/lib/verticals/registry";

export interface SidebarData {
  shop: string;
  /** Ảnh đại diện Google của người đăng nhập; null thì hiện chữ viết tắt. */
  avatar: string | null;
  channels: string;
  todos: number;
  /** Mã từng việc đang gợi ý: để thanh bên trừ các việc đã đánh dấu xong (lưu trong trình duyệt). */
  todoIds: string[];
  alertsFiring: number;
  plan: Plan;
  planLabel: string;
  sources: number;
  maxSources: number;
  /** Tên hiển thị của người đăng nhập (cho thanh trên). */
  userName: string;
  /** Cây điều hướng: dashboard mới sửa gần đây và các nguồn dữ liệu (tối đa 8 mỗi loại). */
  dashboards: { id: string; name: string }[];
  sourceList: { id: string; name: string }[];
}

const TREE_LIMIT = 8;

/** Thử một phần dữ liệu của thanh bên; lỗi (chưa chạy migration, mạng...) thì dùng giá trị mặc định, không làm hỏng trang. */
async function attempt<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.error(`[shell/sidebar] ${label}`, e instanceof Error ? e.message : e);
    return fallback;
  }
}

/**
 * Số liệu cho thanh bên của các trang sau đăng nhập (đọc qua RLS bằng client của người dùng): tên cửa hàng, các kênh có
 * đơn, số việc cần làm, số cảnh báo đang báo, gói và số nguồn đã dùng. Lãi từng đơn dùng chung bộ nhớ đệm của computeProfit.
 */
export async function loadSidebar(supabase: SupabaseClient, userId: string, userName: string, avatar: string | null = null, vertical: VerticalId | null = null): Promise<SidebarData> {
  // Subdomain không bán hàng (ad, social, digital): không tính lãi từng đơn, việc cần làm tính từ báo cáo của vertical đó.
  const ecom = !vertical || vertical === "ecom";
  const base: SidebarData = {
    shop: shopName(null, userName), avatar, channels: "", todos: 0, todoIds: [], alertsFiring: 0,
    plan: "free", planLabel: PLAN_LIMITS.free.label, sources: 0, maxSources: MAX_SOURCES_PER_WORKSPACE,
    userName, dashboards: [], sourceList: [],
  };
  const mem = await attempt("workspace", async () => {
    const { data } = await supabase.from("workspace_members").select("workspace_id").eq("user_id", userId).limit(1).maybeSingle();
    return (data?.workspace_id as string | undefined) ?? null;
  }, null);
  if (!mem) return base;

  const [ws, sourceRows, dashboardRows, alertsFiring, profit, doneKeys] = await Promise.all([
    attempt("plan", async () => {
      const { data, error } = await supabase.from("workspaces").select("name, plan, plan_until").eq("id", mem).maybeSingle();
      if (error) {
        // Chưa chạy migration 0014 (chưa có cột plan): chỉ đọc tên.
        const { data: d2 } = await supabase.from("workspaces").select("name").eq("id", mem).maybeSingle();
        return { name: (d2?.name as string | undefined) ?? null, plan: "free" as Plan };
      }
      return { name: (data?.name as string | undefined) ?? null, plan: effectivePlan(data?.plan, data?.plan_until as string | null | undefined, new Date()) };
    }, { name: null, plan: "free" as Plan }),
    attempt("sources", async () => {
      const { data, count } = await supabase.from("data_sources").select("id, name, sheet_name", { count: "exact" }).eq("workspace_id", mem).order("created_at", { ascending: false }).limit(TREE_LIMIT);
      return { count: count ?? 0, list: (data ?? []).map((r) => ({ id: r.id as string, name: ((r.name as string | null) ?? (r.sheet_name as string | null) ?? "Nguồn dữ liệu").trim() })) };
    }, { count: 0, list: [] as { id: string; name: string }[] }),
    attempt("dashboards", async () => {
      const { data } = await supabase.from("dashboards").select("id, name").eq("workspace_id", mem).order("updated_at", { ascending: false }).limit(TREE_LIMIT);
      return (data ?? []).map((r) => ({ id: r.id as string, name: ((r.name as string | null) ?? "").trim() || "Dashboard" }));
    }, [] as { id: string; name: string }[]),
    attempt("alerts", async () => {
      const { data: dash } = await supabase.from("dashboards").select("id").eq("workspace_id", mem);
      const ids = (dash ?? []).map((d) => d.id as string);
      if (!ids.length) return 0;
      const { count, error } = await supabase.from("alert_rules").select("id", { count: "exact", head: true })
        .in("dashboard_id", ids).eq("enabled", true).eq("last_state", "firing");
      if (error) return 0;
      return count ?? 0;
    }, 0),
    attempt("profit", async () => {
      if (!ecom) return null;
      const src = await findOrdersSource(supabase, mem);
      if (!src) return null;
      return (await computeProfitFor(supabase, mem, src.id)).summary;
    }, null),
    // Việc gợi ý đã đánh dấu xong (lưu ở máy chủ, migration 0027); chưa có bảng thì coi như chưa việc nào xong.
    attempt("todo actions", () => doneTodoKeys(supabase, mem), [] as string[]),
  ]);
  const doneSet = new Set(doneKeys);
  const verticalTodos = ecom ? null : await attempt("vertical todos", () => loadVerticalTodos(supabase, mem, vertical!), null);
  const todoIds = (verticalTodos ? verticalTodos.todos.map((t) => t.id) : profit ? buildTodos(profit).map((t) => t.id) : []).filter((id) => !doneSet.has(id));

  return {
    ...base,
    shop: shopName(ws.name, userName),
    channels: profit ? channelLine(profit.channels) : "",
    todos: todoIds.length,
    todoIds,
    alertsFiring,
    plan: ws.plan,
    planLabel: PLAN_LIMITS[ws.plan].label,
    maxSources: PLAN_LIMITS[ws.plan].maxSources,
    sources: sourceRows.count,
    sourceList: sourceRows.list,
    dashboards: dashboardRows,
  };
}
