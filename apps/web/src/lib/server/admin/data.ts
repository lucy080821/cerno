import "server-only";
import type { User } from "@supabase/supabase-js";
import { startOfMonthVn } from "@/lib/plan";
import { MAX_AUDIO_SECONDS } from "@/lib/publish/transcript";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { TRIAL_KEY } from "@/lib/admin/trial";
import { summarizeAiUsage, vnDays, type AiUsageRow, type AiUsageSummary } from "@/lib/admin/ai-usage";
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
  for (const v of vids ?? []) mins.set(v.workspace_id as string, (mins.get(v.workspace_id as string) ?? 0) + Math.min(Number(v.duration_sec ?? 0), MAX_AUDIO_SECONDS) / 60);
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

/** Mức dùng Claude bằng key của Cerno trong `days` ngày gần nhất (giờ VN) + email của 20 người tốn nhất; null nếu đọc lỗi. */
export async function loadAiUsage(days: number): Promise<(AiUsageSummary & { emails: Map<string, string> }) | null> {
  const admin = createAdminClient();
  const range = vnDays(days);
  const rows: AiUsageRow[] = [];
  const PAGE = 1000; // Supabase trả tối đa 1.000 dòng mỗi lần
  for (;;) {
    const { data, error } = await admin
      .from("ai_usage")
      .select("user_id, day, requests, input_tokens, output_tokens, cost_micro")
      .eq("provider", "anthropic")
      .gte("day", range[0]!)
      .order("day")
      .order("user_id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) {
      console.warn("[admin] ai_usage:", error.message);
      return null;
    }
    rows.push(...(data as AiUsageRow[]));
    if (data.length < PAGE) break;
  }
  const sum = summarizeAiUsage(rows, range);
  const emails = new Map<string, string>();
  await Promise.all(sum.users.slice(0, 20).map(async (u) => {
    const { data } = await admin.auth.admin.getUserById(u.key);
    if (data.user?.email) emails.set(u.key, data.user.email);
  }));
  return { ...sum, emails };
}

export async function loadTeam(): Promise<AdminMember[]> {
  const { data } = await createAdminClient().from("admin_users").select("user_id, email, role, created_at").order("created_at");
  return (data ?? []) as AdminMember[];
}

export async function loadAudit(limit = 100): Promise<AuditRow[]> {
  const { data } = await createAdminClient().from("admin_audit_log").select("id, actor_email, action, target, detail, created_at").order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as AuditRow[];
}
