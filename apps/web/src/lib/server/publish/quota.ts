import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_LIMITS } from "@/lib/limits";
import { channelViolation, postsViolation, repurposeViolation, startOfDayVn, startOfMonthVn, storageViolation, type Plan, type PlanViolation } from "@/lib/plan";
import { planForWorkspace } from "@/lib/server/plan";

/**
 * Hạn mức của app quản lý media theo gói: số kênh (nhóm tài khoản của một thương hiệu trên nhiều nền tảng) và tổng dung lượng thư viện.
 * Đếm bằng service role. Lỗi đếm (vd cột chưa có) thì KHÔNG chặn: mất giới hạn chứ không mất tính năng.
 */

export interface MediaUsage {
  plan: Plan;
  channels: number;
  storageBytes: number;
}

/** Số KÊNH (nhóm tài khoản của một thương hiệu, bảng social_channels) của workspace. null nếu không đếm được (chưa chạy migration 0042). */
export async function channelCount(admin: SupabaseClient, workspaceId: string): Promise<number | null> {
  const { count, error } = await admin.from("social_channels").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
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

/**
 * Giữ một lượt tách Short thử cho video này: ghi dòng TRƯỚC rồi mới đếm nên hai yêu cầu song song không cùng vượt được. Video đã dùng lượt thì tách lại
 * không tốn thêm. `release` trả lượt khi AI không ra kết quả. Bảng chưa có (chưa chạy migration 0056) thì coi như hết lượt, vì mỗi lượt là tiền AI thật.
 */
export async function claimRepurposeTrial(admin: SupabaseClient, workspaceId: string, videoId: string, plan: Plan): Promise<{ violation: PlanViolation } | { left: number; release: () => Promise<void> }> {
  const table = () => admin.from("repurpose_trials");
  const { data: added, error } = await table().upsert({ workspace_id: workspaceId, video_id: videoId }, { onConflict: "workspace_id,video_id", ignoreDuplicates: true }).select("video_id");
  const release = async () => {
    if (added?.length) await table().delete().eq("workspace_id", workspaceId).eq("video_id", videoId);
  };
  const res = error ? null : await table().select("video_id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  const used = res && !res.error ? (res.count ?? 0) : Infinity;
  const violation = repurposeViolation(plan, used);
  // Video đã có lượt từ trước luôn được tách lại.
  if (violation && (error || added?.length)) {
    await release();
    return { violation };
  }
  return { left: Math.max(0, PLAN_LIMITS[plan].repurposeTrial - used), release };
}

export const limitsFor = (plan: Plan) => PLAN_LIMITS[plan];

/**
 * Số phút lời thoại đã nhận dạng trong tháng (giờ VN) của workspace, tính theo video có `analysis_started_at` trong tháng (mỗi video tối đa `sttVideoSeconds` của gói).
 * shortcut: phân tích lại cùng một video chỉ tính một lần (ghi đè ngày), nên đếm hụt; cần bảng đếm riêng nếu muốn chính xác. null = không đếm được (không chặn).
 */
export async function sttMinutesUsed(admin: SupabaseClient, workspaceId: string, excludeVideoId: string): Promise<number | null> {
  const [plan, { data, error }] = await Promise.all([
    planForWorkspace(workspaceId),
    admin
      .from("social_videos")
      .select("duration_sec")
      .eq("workspace_id", workspaceId)
      .neq("id", excludeVideoId)
      .gte("analysis_started_at", startOfMonthVn(new Date()))
      .in("analysis_status", ["running", "done", "no_speech", "failed"])
      .limit(5000),
  ]);
  if (error) return null;
  return (data ?? []).reduce((sum, r) => sum + Math.min(Number(r.duration_sec ?? 0), PLAN_LIMITS[plan].sttVideoSeconds), 0) / 60;
}

/**
 * Còn chỗ cho `adding` bài nữa trong ngày VN chứa `at` không? Đếm bài đã hẹn/đang đăng/đã đăng của workspace trong ngày đó, trừ các bài của video này (đang được lưu lại).
 * null = được (kể cả khi không đếm được). Tính theo `scheduled_at` (đăng ngay cũng ghi giờ hiện tại vào đó). shortcut: không nguyên tử, hai lần lưu song song vẫn có thể cùng qua hạn mức.
 */
export async function checkPostsRoom(admin: SupabaseClient, workspaceId: string, at: Date, adding: number, excludeVideoId: string): Promise<PlanViolation | null> {
  const from = startOfDayVn(at);
  const to = new Date(Date.parse(from) + 86_400_000).toISOString();
  const [plan, res] = await Promise.all([
    planForWorkspace(workspaceId),
    admin.from("social_posts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).neq("video_id", excludeVideoId).in("status", ["scheduled", "publishing", "published"]).gte("scheduled_at", from).lt("scheduled_at", to),
  ]);
  return res.error ? null : postsViolation(plan, res.count ?? 0, adding);
}
