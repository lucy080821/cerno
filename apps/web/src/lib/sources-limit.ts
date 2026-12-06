import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_LIMITS } from "@/lib/limits";
import { effectivePlan } from "@/lib/plan";

/**
 * Số nguồn dữ liệu tối đa của workspace theo gói (miễn phí 5, trả phí 30). Đọc cột `workspaces.plan` bằng client được truyền vào;
 * không đọc được (chưa chạy migration 0014, lỗi mạng) thì dùng hạn mức gói miễn phí để không mở rộng quyền ngoài ý muốn.
 */
export async function maxSourcesFor(db: SupabaseClient, workspaceId: string): Promise<number> {
  try {
    const { data } = await db.from("workspaces").select("plan, plan_until").eq("id", workspaceId).maybeSingle();
    return PLAN_LIMITS[effectivePlan(data?.plan, data?.plan_until as string | null | undefined, new Date())].maxSources;
  } catch {
    return PLAN_LIMITS[effectivePlan(null, null, new Date())].maxSources;
  }
}

/** Câu báo khi đã đủ số nguồn của gói. */
export function sourceLimitMessage(max: number): string {
  return `Đã đạt giới hạn ${max} nguồn dữ liệu của gói hiện tại. Hãy xóa bớt nguồn không dùng hoặc nâng cấp gói.`;
}
