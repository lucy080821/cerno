import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  actionState, dueState, isMeasurable, judge, measureWindows, scopeOf, snapshotOf,
  type ActionInput, type ActionKind, type ActionPlan, type ActionResult, type ActionRow, type MeasureDays, type Snapshot,
} from "@/lib/profit/actions";
import { runScenario, type Scenario } from "@/lib/profit/simulate";
import { loadFeeConfig, makeFeeEstimator } from "./fees";
import { computeProfitRange, findOrdersSource } from "./profit";
import { todayVn } from "./alerts/windows";

/**
 * Phần server của "Việc đã làm" (bảng `todo_actions`, migration 0027): tạo (chụp số liệu trước), liệt kê, xoá và đo kết quả khi đến hạn.
 * Số liệu trước/sau tính bằng `computeProfitRange` nên khớp các trang lãi. Ghi kết quả đo bằng service role (người dùng không có policy sửa).
 */

const missingTable = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /todo_actions/.test(e.message ?? ""));

export const isMissingActionsTable = missingTable;

interface DbRow {
  id: string;
  source: "todo" | "whatif";
  todo_key: string | null;
  kind: ActionKind;
  subject_key: string | null;
  subject_name: string;
  note: string;
  plan: ActionPlan | null;
  expected: { profitPerOrder: number | null } | null;
  baseline: Snapshot;
  measure_days: MeasureDays | null;
  done_on: string;
  measure_after: string | null;
  result: ActionResult | null;
  created_at: string;
  workspace_id?: string;
}

const toRow = (r: DbRow): ActionRow => ({
  id: r.id, source: r.source, todoKey: r.todo_key, kind: r.kind, subjectKey: r.subject_key, subjectName: r.subject_name, note: r.note,
  plan: r.plan ?? {}, expected: r.expected, baseline: r.baseline, measureDays: r.measure_days, doneOn: r.done_on, measureAfter: r.measure_after,
  result: r.result, createdAt: r.created_at,
});

const COLUMNS = "id, source, todo_key, kind, subject_key, subject_name, note, plan, expected, baseline, measure_days, done_on, measure_after, result, created_at";

/** Mới nhất trước, tối đa 200 dòng. `available = false` khi chưa chạy migration. */
export async function listActions(db: SupabaseClient, workspaceId: string): Promise<{ available: boolean; actions: ActionRow[] }> {
  const { data, error } = await db.from("todo_actions").select(COLUMNS).eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(200);
  if (error) {
    if (missingTable(error)) return { available: false, actions: [] };
    throw new Error(error.message);
  }
  return { available: true, actions: ((data ?? []) as DbRow[]).map(toRow) };
}

/** Mã các việc gợi ý đã đánh dấu xong (để thanh bên không đếm lại). Lỗi/thiếu bảng thì rỗng. */
export async function doneTodoKeys(db: SupabaseClient, workspaceId: string): Promise<string[]> {
  const { data, error } = await db.from("todo_actions").select("todo_key").eq("workspace_id", workspaceId).eq("source", "todo").limit(500);
  if (error) return [];
  return (data ?? []).map((r) => r.todo_key as string | null).filter((k): k is string => !!k);
}

export class ActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Kịch bản mô phỏng của một thay đổi đã thử (khoá sản phẩm + thông số). */
export function scenarioOf(kind: ActionKind, subjectKey: string | null, plan: ActionPlan): Scenario {
  const sc: Scenario = {};
  if (subjectKey && plan.deltaPct !== undefined) sc.prices = [{ key: subjectKey, deltaPct: plan.deltaPct }];
  if (subjectKey && plan.unitCost !== undefined) sc.unitCosts = [{ key: subjectKey, unitCost: plan.unitCost }];
  if (plan.adsDeltaPct !== undefined) sc.ads = [{ channel: "*", deltaPct: plan.adsDeltaPct }];
  return sc;
}

/**
 * Ghi một việc đã làm: chụp số liệu của N ngày TRƯỚC hôm nay (theo giờ Việt Nam), lưu bằng client của người dùng (RLS: owner/editor).
 * Thay đổi đã thử ở mô phỏng thì lưu kèm lãi mỗi đơn dự kiến để so với thực tế.
 */
export async function createAction(args: { user: SupabaseClient; workspaceId: string; userId: string; input: ActionInput; now?: Date }): Promise<ActionRow> {
  const { user, workspaceId, userId, input } = args;
  const kind = input.kind as ActionKind;
  const measurable = isMeasurable(kind);
  const days = measurable ? (input.days ?? 14) : null;
  const doneOn = todayVn(args.now ?? new Date());
  const subjectKey = input.subjectKey ?? null;
  const scope = scopeOf(kind, subjectKey);
  if (scope === "product" && !subjectKey) throw new ActionError("Thiếu sản phẩm", 400);

  const win = measureWindows(doneOn, days ?? 14);
  // Việc của subdomain khác (quảng cáo, mạng xã hội, website) không dựa trên đơn hàng: chỉ ghi nhận đã xong, không chụp số liệu lãi.
  const ecom = kind !== "vertical_todo";
  const [source, fees] = ecom ? await Promise.all([findOrdersSource(user, workspaceId), loadFeeConfig(user, workspaceId)]) : [null, undefined];
  if (ecom && !source) throw new ActionError("Chưa có dữ liệu đơn hàng", 404);
  const baseline = ecom && source ? snapshotOf((await computeProfitRange(source.id, fees, win.before)).summary, scope, subjectKey, win.before) : ({} as Snapshot);

  let expected: { profitPerOrder: number | null } | null = null;
  if (ecom && source && input.source === "whatif") {
    const { orders, summary } = await computeProfitRange(source.id, fees, win.before);
    const r = runScenario(orders, scenarioOf(kind, subjectKey, input.plan ?? {}), makeFeeEstimator(fees), summary);
    expected = { profitPerOrder: scope === "product" ? (r.products.find((p) => p.key === subjectKey)?.after.profitPerOrder ?? null) : r.after.avgProfit };
  }

  const { data, error } = await user
    .from("todo_actions")
    .insert({
      workspace_id: workspaceId, source: input.source, todo_key: input.source === "todo" ? input.todoKey : null, kind, subject_key: subjectKey,
      subject_name: input.subjectName ?? "", note: input.note ?? "", plan: input.plan ?? {}, expected, baseline,
      measure_days: days, done_on: doneOn, measure_after: days ? win.measureAfter : null, created_by: userId,
    })
    .select(COLUMNS)
    .single();
  if (error) {
    if (missingTable(error)) throw new ActionError("Cần chạy migration 0027_todo_actions.sql trên Supabase trước.", 409);
    if (error.code === "23505") throw new ActionError("Việc này đã được đánh dấu xong.", 409);
    if (error.code === "42501") throw new ActionError("Bạn không có quyền sửa dữ liệu của workspace này.", 403);
    throw new Error(error.message);
  }
  return toRow(data as DbRow);
}

export async function deleteAction(user: SupabaseClient, workspaceId: string, id: string): Promise<void> {
  const { error } = await user.from("todo_actions").delete().eq("workspace_id", workspaceId).eq("id", id);
  if (error) {
    if (missingTable(error)) throw new ActionError("Cần chạy migration 0027_todo_actions.sql trên Supabase trước.", 409);
    throw new Error(error.message);
  }
}

/**
 * Đo các việc đã đến hạn (của một workspace, hoặc mọi workspace khi bỏ trống) và ghi kết quả bằng service role `admin`.
 * Việc chưa đủ ngày/chưa đủ dữ liệu được để nguyên, lỗi một việc không ảnh hưởng việc khác.
 */
export async function measureDueActions(admin: SupabaseClient, opts: { workspaceId?: string; now?: Date; limit?: number } = {}): Promise<{ checked: number; measured: number }> {
  const today = todayVn(opts.now ?? new Date());
  let q = admin.from("todo_actions").select(COLUMNS + ", workspace_id").is("result", null).not("measure_days", "is", null).lte("measure_after", today).order("measure_after", { ascending: true }).limit(opts.limit ?? 60);
  if (opts.workspaceId) q = q.eq("workspace_id", opts.workspaceId);
  const { data, error } = await q;
  if (error || !data) return { checked: 0, measured: 0 };
  const rows = data as unknown as DbRow[];
  let measured = 0;
  const sourceCache = new Map<string, Awaited<ReturnType<typeof findOrdersSource>>>();
  const feeCache = new Map<string, Awaited<ReturnType<typeof loadFeeConfig>>>();
  for (const r of rows) {
    try {
      const ws = r.workspace_id as string;
      if (!sourceCache.has(ws)) sourceCache.set(ws, await findOrdersSource(admin, ws));
      const source = sourceCache.get(ws);
      if (!source || !r.measure_days) continue;
      if (!feeCache.has(ws)) feeCache.set(ws, await loadFeeConfig(admin, ws));
      const fees = feeCache.get(ws);
      const win = measureWindows(r.done_on, r.measure_days);
      const afterRes = await computeProfitRange(source.id, fees, win.after);
      const state = dueState(win.after, today, afterRes.fullSummary.dateMax);
      if (state !== "ready") continue;
      const scope = scopeOf(r.kind, r.subject_key);
      const after = snapshotOf(afterRes.summary, scope, r.subject_key, win.after);
      const result: ActionResult = { after, judgement: judge(r.kind, r.baseline, after) };
      const { error: upErr } = await admin.from("todo_actions").update({ result, measured_at: new Date().toISOString() }).eq("id", r.id).is("result", null);
      if (!upErr) measured++;
    } catch (e) {
      console.error("[profit-actions] measure failed", e instanceof Error ? e.message : e);
    }
  }
  return { checked: rows.length, measured };
}

export { actionState };
