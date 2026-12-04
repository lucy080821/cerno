import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_LIMITS } from "@/lib/limits";
import { normalizePlan } from "@/lib/plan";

/**
 * Số nguồn dữ liệu tối đa của workspace theo gói (miễn phí 5, trả phí 30). Đọc cột `workspaces.plan` bằng client được truyền vào;
 * không đọc được (chưa chạy migration 0014, lỗi mạng) thì dùng hạn mức gói miễn phí để không mở rộng quyền ngoài ý muốn.
 */
export async function maxSourcesFor(db: SupabaseClient, workspaceId: string): Promise<number> {
  try {
    const { data } = await db.from("workspaces").select("plan").eq("id", workspaceId).maybeSingle();
    return PLAN_LIMITS[normalizePlan(data?.plan)].maxSources;
  } catch {
    return PLAN_LIMITS.free.maxSources;
  }
}

/** Câu báo khi đã đủ số nguồn của gói. */
export function sourceLimitMessage(max: number): string {
  return `Đã đạt giới hạn ${max} nguồn dữ liệu của gói hiện tại. Hãy xóa bớt nguồn không dùng hoặc nâng cấp gói.`;
}
