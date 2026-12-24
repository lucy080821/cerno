import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLAN_LIMITS } from "@/lib/limits";
import { planForWorkspace } from "@/lib/server/plan";

/**
 * Hạn mức Claude (Anthropic, AI nâng cao). Chỉ gói Trả phí được dùng (xem `PLAN_LIMITS[plan].claude`); gói Miễn phí chỉ có Groq.
 * Mỗi người có trần lượt/ngày và lượt/tháng theo gói, và cả hệ thống có trần chi phí tháng: chạm trần thì Claude tự dừng
 * (Groq miễn phí vẫn chạy). Bộ đếm nằm ở DB (migration 0010) và kiểm tra nguyên tử.
 * Biến môi trường AI_USER_DAILY_PAID / AI_USER_MONTHLY_PAID / AI_MONTHLY_BUDGET_USD (nếu đặt) ghi đè mặc định của gói Trả phí.
 */
export interface QuotaLimits {
  daily: number;
  monthly: number;
  /** Trần chi phí tháng của cả hệ thống, micro-USD. */
  budgetMicro: number;
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

export function quotaLimits(): QuotaLimits {
  const paid = PLAN_LIMITS.paid;
  return {
    daily: Math.floor(num(process.env.AI_USER_DAILY_PAID, paid.claudeDaily)),
    monthly: Math.floor(num(process.env.AI_USER_MONTHLY_PAID, paid.claudeMonthly)),
    // Mặc định 4 USD: chừa 1 USD trong ngân sách 5 USD/tháng cho sai số ước tính chi phí.
    budgetMicro: Math.round(num(process.env.AI_MONTHLY_BUDGET_USD, 4) * 1_000_000),
  };
}

export type ReserveResult = "ok" | "plan" | "daily" | "monthly" | "budget" | "error";

export const QUOTA_MESSAGES: Record<Exclude<ReserveResult, "ok">, string> = {
  plan: "Gói Miễn phí không có Claude (AI nâng cao). Nâng cấp gói để dùng.",
  daily: "Bạn đã dùng hết lượt AI nâng cao của hôm nay, mai thử lại nhé.",
  monthly: "Bạn đã dùng hết lượt AI nâng cao của tháng này.",
  budget: "AI nâng cao đã hết ngân sách tháng này. Nó sẽ hoạt động lại vào đầu tháng sau.",
  error: "Không kiểm tra được hạn mức AI nâng cao, thử lại sau.",
};

/**
 * Giữ chỗ một lượt Claude (kiểm tra gói + hạn mức + tăng bộ đếm). Lỗi DB thì từ chối (đóng): thà không có Claude còn hơn mất kiểm soát chi phí.
 * Gói không có Claude trả "plan" ngay, không chạm bộ đếm.
 */
export async function reservePaid(userId: string, limits: QuotaLimits = quotaLimits(), trial = false): Promise<ReserveResult> {
  const admin = createAdminClient();
  const { data: member, error: memberError } = await admin.from("workspace_members").select("workspace_id").eq("user_id", userId).limit(1).maybeSingle();
  if (memberError) {
    console.error("[ai-quota] membership lỗi:", memberError.message);
    return "error";
  }
  if (!member) return "plan";
  const plan = await planForWorkspace(member.workspace_id as string);
  if (!trial && !PLAN_LIMITS[plan].claude) return "plan";
  const { data, error } = await admin.rpc("ai_usage_reserve", {
    p_user: userId,
    p_daily: limits.daily,
    p_monthly: limits.monthly,
    p_budget_micro: limits.budgetMicro,
  });
  if (error) {
    console.error("[ai-quota] reserve lỗi:", error.message);
    return "error";
  }
  return data === "ok" || data === "daily" || data === "monthly" || data === "budget" ? data : "error";
}

/** Ghi token và chi phí thực tế sau khi gọi xong. Không ném lỗi: ghi hụt còn hơn làm hỏng câu trả lời đã gửi. */
export async function recordPaid(userId: string, inputTokens: number, outputTokens: number, costMicro: number): Promise<void> {
  const { error } = await createAdminClient().rpc("ai_usage_record", {
    p_user: userId,
    p_input: inputTokens,
    p_output: outputTokens,
    p_cost_micro: costMicro,
  });
  if (error) console.error("[ai-quota] record lỗi:", error.message);
}

/** Ghi một lượt gọi Claude bằng key RIÊNG của người dùng (bảng riêng, không tính vào hạn mức hay ngân sách của Cerno). Không ném lỗi. */
export async function recordOwn(userId: string, model: string, inputTokens: number, outputTokens: number, costMicro: number): Promise<void> {
  const { error } = await createAdminClient().rpc("ai_own_usage_record", {
    p_user: userId,
    p_model: model,
    p_input: inputTokens,
    p_output: outputTokens,
    p_cost_micro: costMicro,
  });
  if (error) console.error("[ai-quota] record key riêng lỗi:", error.message);
}

/** Trả lại lượt đã giữ chỗ khi cuộc gọi thất bại trước khi sinh được gì (người dùng không mất lượt vì lỗi hệ thống). */
export async function releasePaid(userId: string): Promise<void> {
  const { error } = await createAdminClient().rpc("ai_usage_release", { p_user: userId });
  if (error) console.error("[ai-quota] release lỗi:", error.message);
}
