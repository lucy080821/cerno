import "server-only";
import type { User } from "@supabase/supabase-js";
import { PLAN_LIMITS } from "@/lib/limits";
import { effectivePlan, startOfMonthVn } from "@/lib/plan";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { TRIAL_KEY } from "@/lib/admin/trial";
import { summarizeAiUsage, vnDays, type AiUsageRow } from "@/lib/admin/ai-usage";
import type { AdminMember, AuditRow, Overview, WorkspaceRow } from "@/lib/admin/types";

const memo = new Map<string, { at: number; value: Overview }>();
const TTL = 60_000;

/** Toàn bộ số liệu (RPC admin_overview), nhớ 60 giây để mở nhiều trang liên tiếp không đè lên DB. null nếu chưa chạy migration 0043. */
export async function loadOverview(days = 30): Promise<Overview | null> {
  const key = String(days);
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const { data, error } = await createAdminClient().rpc("admin_overview", { p_days: days });
  if (error || !data) {
    console.warn("[admin] admin_overview:", error?.message);
    return null;
  }
  const value = data as unknown as Overview;
  memo.set(key, { at: Date.now(), value });
  return value;
}

export async function loadWorkspaces(q: string): Promise<WorkspaceRow[]> {
  const { data, error } = await createAdminClient().rpc("admin_workspaces", { p_q: q.slice(0, 80), p_limit: 100 });
  if (error) {
    console.warn("[admin] admin_workspaces:", error.message);
    return [];
  }
  const rows = (data ?? []) as WorkspaceRow[];
  // Phút nghe tháng này theo từng workspace (cùng cách đếm với hạn mức: video có analysis_started_at trong tháng).
  const { data: vids } = await createAdminClient()
    .from("social_videos")
    .select("workspace_id, duration_sec")
    .in("workspace_id", rows.map((r) => r.id))
    .gte("analysis_started_at", startOfMonthVn(new Date()))
    .limit(20000);
  const mins = new Map<string, number>();
  const cap = new Map(rows.map((r) => [r.id, PLAN_LIMITS[effectivePlan(r.plan, r.plan_until, new Date())].sttVideoSeconds]));
  for (const v of vids ?? []) mins.set(v.workspace_id as string, (mins.get(v.workspace_id as string) ?? 0) + Math.min(Number(v.duration_sec ?? 0), cap.get(v.workspace_id as string)!) / 60);
  return rows.map((r) => ({ ...r, stt_minutes: Math.round(mins.get(r.id) ?? 0) }));
}

/** Giá trị đang lưu của một khoá trong `app_config` (null = chưa đặt). */
export async function loadConfig(key: string): Promise<string | null> {
  const { data } = await createAdminClient().from("app_config").select("value").eq("key", key).maybeSingle();
  return typeof data?.value === "string" ? data.value : null;
}

export async function saveConfig(key: string, value: string): Promise<boolean> {
  const { error } = await createAdminClient().from("app_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return false;
  // Áp ngay cho tiến trình này (các tiến trình khác nhận trong ≤ 1 phút).
  process.env[key] = value;
  await ensureRuntimeConfig(true);
  return true;
}

export const loadTrial = () => loadConfig(TRIAL_KEY);
export const saveTrial = (value: string) => saveConfig(TRIAL_KEY, value);

/** Người đăng ký mới nhất trước; null nếu đọc lỗi. shortcut: chỉ 100 người mới nhất, thêm phân trang khi vượt. */
export async function loadUsers(): Promise<User[] | null> {
  const { data, error } = await createAdminClient().auth.admin.listUsers({ page: 1, perPage: 100 });
  if (error) {
    console.warn("[admin] listUsers:", error.message);
    return null;
  }
  return data.users.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Mọi dòng từ ngày `from` của một bảng đếm lượt Claude; null nếu đọc lỗi (vd chưa chạy migration 0050). */
async function usageRows<T extends AiUsageRow>(table: "ai_usage" | "ai_own_usage", from: string): Promise<T[] | null> {
  const rows: T[] = [];
  const PAGE = 1000; // Supabase trả tối đa 1.000 dòng mỗi lần
  const tie = table === "ai_usage" ? "provider" : "model"; // cột cuối của khoá chính, để phân trang không trùng/sót
  for (;;) {
    const { data, error } = await createAdminClient().from(table).select("*").gte("day", from).order("day").order("user_id").order(tie).range(rows.length, rows.length + PAGE - 1);
    if (error) {
      console.warn(`[admin] ${table}:`, error.message);
      return null;
    }
    rows.push(...(data as T[]));
    if (data.length < PAGE) return rows;
  }
}

/** Mức dùng Claude trong `days` ngày gần nhất (giờ VN): key của Cerno (`cerno`), key riêng của người dùng (`own`, gộp theo người + model). */
export async function loadAiUsage(days: number) {
  const range = vnDays(days);
  const [cernoRows, ownRows] = await Promise.all([usageRows("ai_usage", range[0]!), usageRows<AiUsageRow & { model: string }>("ai_own_usage", range[0]!)]);
  const cerno = cernoRows && summarizeAiUsage(cernoRows, range);
  const own = ownRows && summarizeAiUsage(ownRows.map((r) => ({ ...r, user_id: `${r.user_id} ${r.model}` })), range);
  const ids = new Set([...(cerno?.users ?? []).slice(0, 20), ...(own?.users ?? []).slice(0, 20)].map((u) => u.key.split(" ")[0]!));
  const emails = new Map<string, string>();
  await Promise.all([...ids].map(async (id) => {
    const { data } = await createAdminClient().auth.admin.getUserById(id);
    if (data.user?.email) emails.set(id, data.user.email);
  }));
  return { cerno, own, emails };
}

export async function loadTeam(): Promise<AdminMember[]> {
  const { data } = await createAdminClient().from("admin_users").select("user_id, email, role, created_at").order("created_at");
  return (data ?? []) as AdminMember[];
}

export async function loadAudit(limit = 100): Promise<AuditRow[]> {
  const { data } = await createAdminClient().from("admin_audit_log").select("id, actor_email, action, target, detail, created_at").order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as AuditRow[];
}
