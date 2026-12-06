import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLAN_LIMITS } from "@/lib/limits";
import { effectivePlan, monthKeyVn, normalizePlan, startOfDayVn, type Plan } from "@/lib/plan";

/**
 * Gói và bộ đếm hạn mức phía server (service role). Chịu được việc migration 0014 chưa chạy: gói mặc định là miễn phí,
 * còn bộ đếm email lỗi thì KHÔNG chặn gửi (chỉ mất giới hạn, không mất tính năng).
 */

export interface DashboardPlan {
  plan: Plan;
  workspaceId: string;
}

/** Gói của workspace chứa dashboard. null nếu dashboard không tồn tại. */
export async function planForDashboard(dashboardId: string): Promise<DashboardPlan | null> {
  const admin = createAdminClient();
  const { data: d } = await admin.from("dashboards").select("workspace_id").eq("id", dashboardId).maybeSingle();
  if (!d) return null;
  const { data: w } = await admin.from("workspaces").select("plan, plan_until").eq("id", d.workspace_id).maybeSingle();
  return { plan: effectivePlan(w?.plan, w?.plan_until, new Date()), workspaceId: d.workspace_id as string };
}

/** Số email đã gửi thành công hôm nay (giờ VN) của workspace. null nếu không đếm được. */
export async function mailsSentToday(workspaceId: string, now = new Date()): Promise<number | null> {
  const { data, error } = await createAdminClient().rpc("mails_sent_since", { p_workspace: workspaceId, p_since: startOfDayVn(now) });
  if (error || typeof data !== "number") return null;
  return data;
}

/** Còn được gửi thêm email hôm nay không (theo gói của workspace chứa dashboard). Không đếm được thì cho phép. */
export async function mailAllowedForDashboard(dashboardId: string, now = new Date()): Promise<boolean> {
  const p = await planForDashboard(dashboardId);
  if (!p) return true;
  const sent = await mailsSentToday(p.workspaceId, now);
  if (sent === null) return true;
  return sent < PLAN_LIMITS[p.plan].mailsPerDay;
}

/** Gói của một workspace (luật/báo cáo theo cửa hàng không có dashboard). */
export async function planForWorkspace(workspaceId: string): Promise<Plan> {
  const { data: w } = await createAdminClient().from("workspaces").select("plan, plan_until").eq("id", workspaceId).maybeSingle();
  return effectivePlan(w?.plan, w?.plan_until, new Date());
}

/** Còn được gửi thêm email hôm nay không (theo gói của workspace). Không đếm được thì cho phép. */
export async function mailAllowedForWorkspace(workspaceId: string, now = new Date()): Promise<boolean> {
  const plan = await planForWorkspace(workspaceId);
  const sent = await mailsSentToday(workspaceId, now);
  if (sent === null) return true;
  return sent < PLAN_LIMITS[plan].mailsPerDay;
}

/** Như `mailAllowedForDashboard`/`mailAllowedForWorkspace`, theo phạm vi của luật hoặc đăng ký. */
export async function mailAllowedForScope(scope: { dashboardId: string | null; workspaceId: string | null }, now = new Date()): Promise<boolean> {
  if (scope.dashboardId) return mailAllowedForDashboard(scope.dashboardId, now);
  if (scope.workspaceId) return mailAllowedForWorkspace(scope.workspaceId, now);
  return true;
}

const AI_PARSE = "alert_ai_parse";

/**
 * Giữ chỗ một lượt "tạo cảnh báo bằng AI" trong tháng (chỉ gói có giới hạn). true = được phép; false = đã hết lượt.
 * Lỗi DB (vd migration chưa chạy) thì cho phép (không chặn tính năng vì lỗi hạ tầng).
 */
export async function reserveAiParse(userId: string, plan: Plan, now = new Date()): Promise<boolean> {
  const limit = PLAN_LIMITS[plan].aiAlertParsePerMonth;
  if (limit === null) return true;
  const { data, error } = await createAdminClient().rpc("feature_usage_reserve", { p_user: userId, p_feature: AI_PARSE, p_period: monthKeyVn(now), p_limit: limit });
  if (error) return true;
  return data === true;
}

/** Trả lại lượt khi AI không phản hồi (không tốn lượt của người dùng). */
export async function releaseAiParse(userId: string, plan: Plan, now = new Date()): Promise<void> {
  if (PLAN_LIMITS[plan].aiAlertParsePerMonth === null) return;
  await createAdminClient().rpc("feature_usage_release", { p_user: userId, p_feature: AI_PARSE, p_period: monthKeyVn(now) });
}

/**
 * Số luật cảnh báo / đăng ký báo cáo ĐANG bật Telegram trong cả workspace (mọi dashboard + phạm vi cửa hàng), không tính dòng `excludeId`
 * (chính dòng đang sửa). Lỗi đếm (vd bảng/cột chưa có do chưa chạy migration) coi là 0: lúc đó cũng chưa lưu được Telegram.
 */
export async function telegramOthersInWorkspace(workspaceId: string, table: "alert_rules" | "report_subscriptions", excludeId?: string): Promise<number> {
  const admin = createAdminClient();
  const count = async (scope: (q: any) => any): Promise<number> => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = admin.from(table).select("id", { count: "exact", head: true }).contains("channels", ["telegram"]);
    if (excludeId) q = q.neq("id", excludeId);
    const { count: n, error } = await scope(q);
    return error ? 0 : (n ?? 0);
  };
  const { data: dashes } = await admin.from("dashboards").select("id").eq("workspace_id", workspaceId);
  const ids = (dashes ?? []).map((d) => d.id as string);
  const [onDashboards, onStore] = await Promise.all([
    ids.length ? count((q) => q.in("dashboard_id", ids)) : Promise.resolve(0),
    count((q) => q.eq("workspace_id", workspaceId).is("dashboard_id", null)),
  ]);
  return onDashboards + onStore;
}
