import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_LIMITS } from "@/lib/limits";
import { CHANNEL_PROVIDERS, channelViolation, storageViolation, type Plan, type PlanViolation } from "@/lib/plan";
import { planForWorkspace } from "@/lib/server/plan";

/**
 * Hạn mức của app quản lý media theo gói: số kênh đăng bài kết nối cùng lúc và tổng dung lượng thư viện.
 * Đếm bằng service role. Lỗi đếm (vd cột chưa có) thì KHÔNG chặn: mất giới hạn chứ không mất tính năng.
 */

export interface MediaUsage {
  plan: Plan;
  channels: number;
  storageBytes: number;
}

/** Số kênh đăng bài đang kết nối (không tính kết nối đã bị thu hồi). null nếu không đếm được. */
export async function channelCount(admin: SupabaseClient, workspaceId: string): Promise<number | null> {
  const { count, error } = await admin
    .from("oauth_connections")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .in("provider", [...CHANNEL_PROVIDERS]);
  return error ? null : (count ?? 0);
}

/** Tổng dung lượng media đang lưu: video, ảnh và bản có phụ đề. null nếu không đếm được. */
export async function storageUsed(admin: SupabaseClient, workspaceId: string): Promise<number | null> {
  type Row = { size_bytes?: number | string | null; subtitled_size?: number | string | null };
  let res: { data: Row[] | null; error: { code?: string } | null } = await admin.from("social_videos").select("size_bytes, subtitled_size").eq("workspace_id", workspaceId).limit(5000);
  // Chưa chạy migration 0038: chưa có bản in phụ đề, chỉ đếm file gốc.
  if (res.error?.code === "42703") res = await admin.from("social_videos").select("size_bytes").eq("workspace_id", workspaceId).limit(5000);
  if (res.error) return null;
  let total = 0;
  for (const r of res.data ?? []) {
    total += Number(r.size_bytes ?? 0) + Number(r.subtitled_size ?? 0);
  }
  return total;
}

export async function mediaUsage(admin: SupabaseClient, workspaceId: string): Promise<MediaUsage> {
  const [plan, channels, storage] = await Promise.all([planForWorkspace(workspaceId), channelCount(admin, workspaceId), storageUsed(admin, workspaceId)]);
  return { plan, channels: channels ?? 0, storageBytes: storage ?? 0 };
}

/** Còn thêm được một kênh mới không? null = được. */
export async function checkChannelRoom(admin: SupabaseClient, workspaceId: string): Promise<PlanViolation | null> {
  const [plan, n] = await Promise.all([planForWorkspace(workspaceId), channelCount(admin, workspaceId)]);
  return n === null ? null : channelViolation(plan, n);
}

/** Còn chỗ cho `adding` byte media nữa không? null = được. */
export async function checkStorageRoom(admin: SupabaseClient, workspaceId: string, adding: number): Promise<PlanViolation | null> {
  const [plan, used] = await Promise.all([planForWorkspace(workspaceId), storageUsed(admin, workspaceId)]);
  return used === null ? null : storageViolation(plan, used, adding);
}

export const limitsFor = (plan: Plan) => PLAN_LIMITS[plan];
