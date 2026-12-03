import type { AlertCondition, AlertMetric, AlertRuleInput, AlertState } from "@dashboard/schema";
import { createClient } from "@/lib/supabase/client";
import type { AlertSchema } from "./alert-form";
import { errorFrom } from "./plan-error";

/**
 * Gọi API cảnh báo (app/api/dashboards/[id]/alerts). Phiên vừa hết hạn (401/503) thì làm mới rồi thử lại một lần.
 */
async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (res.status !== 401 && res.status !== 503) return res;
  try {
    await createClient().auth.refreshSession();
  } catch {
    /* không làm mới được thì vẫn thử lại */
  }
  await new Promise((r) => setTimeout(r, 400));
  return fetch(url, init);
}

export interface AlertRow {
  id: string;
  /** null = cảnh báo của cả cửa hàng (không gắn dashboard). */
  dashboard_id: string | null;
  created_by: string;
  name: string;
  source_prompt: string | null;
  widget_id: string | null;
  metric: AlertMetric;
  condition: AlertCondition;
  recipients: string[];
  channels: string[];
  cooldown_minutes: number;
  notify_recover: boolean;
  enabled: boolean;
  snooze_until: string | null;
  last_state: AlertState;
  last_value: number | null;
  last_checked_at: string | null;
  last_triggered_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface AlertList {
  rules: AlertRow[];
  /** Cảnh báo cửa hàng chưa dùng được vì thiếu migration 0025. */
  migrationNeeded?: boolean;
  /** Cửa hàng chưa có dữ liệu đơn hàng để đặt cảnh báo. */
  noOrders?: boolean;
  /** Subdomain không bán hàng chưa có nguồn dữ liệu nào để đặt cảnh báo. */
  noData?: boolean;
  /** Subdomain của trang (cảnh báo theo cửa hàng). */
  vertical?: "ecom" | "ad" | "social" | "digital" | null;
  isOwner: boolean;
  me: string;
  mailReady: boolean;
  limit: number;
  schema: AlertSchema;
  plan: "free" | "paid";
  planLabel: string;
  limits: { types: string[]; aiParsePerMonth: number | null; channels?: string[] };
}

export interface Summary {
  kind: "single" | "groups" | "deferred";
  verdict: "firing" | "ok" | "insufficient" | "deferred";
  label: string;
  prevLabel?: string;
  value?: number | null;
  prev?: number | null;
  changePct?: number | null;
  z?: number | null;
  mean?: number;
  n?: number;
  reason?: string;
  settleHour?: number;
  groupBy?: string;
  evaluated?: number;
  insufficient?: number;
  violatingCount?: number;
  groups?: { group: string; value: number | null; changePct?: number | null; z?: number | null }[];
}

/** Kết quả "Tạo bằng AI": bản nháp (kèm giá trị hiện tại), câu hỏi lại, lỗi, hoặc AI không dùng được. */
export type ParseResult =
  | { ai: true; draft: { name: string; metric: AlertMetric; condition: AlertCondition; source_prompt: string }; summary: Summary | null }
  | { ai: true; question: string }
  | { ai: true; invalid: true; errors: string[] }
  | { ai: false; error: string };

/** id = dashboard; null = cảnh báo theo cửa hàng (app/api/workspace/alerts). */
const base = (id: string | null) => (id ? `/api/dashboards/${id}/alerts` : "/api/workspace/alerts");

async function call<T>(id: string | null, path: string, init?: RequestInit, query = ""): Promise<T> {
  const res = await apiFetch(`${base(id)}${path}${query}`, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw errorFrom(json as { error?: string; code?: string });
  return json;
}

export const listAlerts = (id: string | null) => call<AlertList>(id, "");
export const createAlert = (id: string | null, input: AlertRuleInput) => call<{ rule: AlertRow }>(id, "", { method: "POST", body: JSON.stringify(input) });
export const updateAlert = (id: string | null, ruleId: string, input: AlertRuleInput) =>
  call<{ rule: AlertRow }>(id, "", { method: "PATCH", body: JSON.stringify(input) }, `?id=${encodeURIComponent(ruleId)}`);
export const deleteAlert = (id: string | null, ruleId: string) => call<{ ok: true }>(id, "", { method: "DELETE" }, `?id=${encodeURIComponent(ruleId)}`);
/** hours = 0 để bỏ tạm hoãn. */
export const snoozeAlert = (id: string | null, ruleId: string, hours: number) =>
  call<{ rule: AlertRow }>(id, "", { method: "PATCH" }, `?id=${encodeURIComponent(ruleId)}&snooze=${hours}`);
export const evaluateAlert = (id: string | null, draft: { metric: AlertMetric; condition: AlertCondition }) =>
  call<{ summary: Summary | null }>(id, "", { method: "POST", body: JSON.stringify(draft) }, "?evaluate=1");

/** Hỏi AI dịch lời mô tả thành luật. Lỗi mạng/máy chủ được trả về dạng `{ai:false}` để giao diện cho tự cài. */
export async function parseAlertText(id: string | null, text: string): Promise<ParseResult> {
  const res = await apiFetch(`${base(id)}/parse`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    // Hết lượt AI của gói: báo bằng hộp thoại riêng (người gọi bắt PlanLimitError).
    if (json.code === "plan_limit") throw errorFrom(json as { error?: string; code?: string });
    return { ai: false, error: typeof json.error === "string" ? json.error : "AI chưa dùng được lúc này." };
  }
  return json as unknown as ParseResult;
}
