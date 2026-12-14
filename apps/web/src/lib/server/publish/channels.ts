import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHANNEL_PROVIDERS, channelViolation, type PlanViolation } from "@/lib/plan";
import { planForWorkspace } from "@/lib/server/plan";

/**
 * Kênh = nhóm tài khoản đăng bài của một thương hiệu trên nhiều nền tảng (bảng `social_channels`, migration 0042). Hạn mức gói tính theo
 * số kênh; mỗi kênh có tối đa một tài khoản cho mỗi nền tảng. Mọi hàm dùng service role và luôn lọc theo workspace.
 * Chưa chạy migration 0042 thì `listChannels` trả null: các nơi gọi bỏ qua việc phân kênh (không chặn, không gom nhóm).
 */
export interface ChannelRow {
  id: string;
  name: string;
}

export const MAX_CHANNEL_NAME = 60;
export const cleanChannelName = (v: unknown): string => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_CHANNEL_NAME);

export async function listChannels(admin: SupabaseClient, workspaceId: string): Promise<ChannelRow[] | null> {
  const { data, error } = await admin.from("social_channels").select("id, name").eq("workspace_id", workspaceId).order("created_at", { ascending: true });
  if (error) return null;
  return (data ?? []) as ChannelRow[];
}

/** Kênh có thuộc workspace này không? null = chưa có bảng kênh (không kiểm). */
export async function channelBelongs(admin: SupabaseClient, workspaceId: string, channelId: string): Promise<boolean | null> {
  if (!/^[0-9a-f-]{36}$/i.test(channelId)) return false;
  const { data, error } = await admin.from("social_channels").select("id").eq("id", channelId).eq("workspace_id", workspaceId).maybeSingle();
  if (error) return null;
  return !!data;
}

/** Tạo kênh mới nếu gói còn chỗ. */
export async function createChannel(admin: SupabaseClient, workspaceId: string, name: string): Promise<{ channel: ChannelRow } | { violation: PlanViolation } | { error: "migration" | "db" }> {
  const [plan, existing] = await Promise.all([planForWorkspace(workspaceId), listChannels(admin, workspaceId)]);
  if (!existing) return { error: "migration" };
  const v = channelViolation(plan, existing.length);
  if (v) return { violation: v };
  const base = cleanChannelName(name) || `Kênh ${existing.length + 1}`;
  const { data, error } = await admin.from("social_channels").insert({ workspace_id: workspaceId, name: base }).select("id, name").single();
  if (error || !data) return { error: "db" };
  return { channel: data as ChannelRow };
}

/** Kênh (của workspace) chưa có tài khoản của nền tảng này: dùng khi người dùng bấm kết nối mà không chọn kênh. */
export async function firstChannelWithoutProvider(admin: SupabaseClient, workspaceId: string, provider: string): Promise<string | null> {
  const channels = await listChannels(admin, workspaceId);
  if (!channels?.length) return null;
  const { data } = await admin.from("oauth_connections").select("channel_id").eq("workspace_id", workspaceId).eq("provider", provider);
  const used = new Set((data ?? []).map((r) => r.channel_id as string | null));
  return channels.find((c) => !used.has(c.id))?.id ?? null;
}

export const isChannelProviderId = (p: string) => CHANNEL_PROVIDERS.includes(p);
