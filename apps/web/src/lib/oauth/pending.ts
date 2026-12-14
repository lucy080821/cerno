import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, encrypt } from "@/lib/server/crypto";
import type { SubAccount } from "./types";

/**
 * Tài khoản con đang chờ người dùng chọn (vd danh sách Fanpage sau khi đăng nhập Facebook). Lưu MÃ HOÁ trong `oauth_pending`
 * (migration 0036, chỉ service role), hết hạn 15 phút, gắn với đúng người dùng + workspace; đọc xong thì xoá.
 */
export async function savePending(admin: SupabaseClient, args: { workspaceId: string; userId: string; provider: string; accounts: SubAccount[]; channelId?: string }): Promise<string> {
  await admin.from("oauth_pending").delete().lt("expires_at", new Date().toISOString());
  const { data, error } = await admin
    .from("oauth_pending")
    .insert({ workspace_id: args.workspaceId, user_id: args.userId, provider: args.provider, payload_enc: encrypt(JSON.stringify({ a: args.accounts, c: args.channelId ?? null })) })
    .select("id")
    .single();
  if (error || !data) throw new Error("Không lưu tạm được danh sách tài khoản.");
  return data.id as string;
}

export async function loadPending(
  admin: SupabaseClient,
  args: { id: string; workspaceId: string; userId: string },
): Promise<{ provider: string; accounts: SubAccount[]; channelId: string | null } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(args.id)) return null;
  const { data } = await admin
    .from("oauth_pending")
    .select("provider, payload_enc, expires_at")
    .eq("id", args.id)
    .eq("workspace_id", args.workspaceId)
    .eq("user_id", args.userId)
    .maybeSingle();
  if (!data || Date.parse(data.expires_at as string) < Date.now()) return null;
  try {
    const raw = JSON.parse(decrypt(data.payload_enc as string)) as SubAccount[] | { a: SubAccount[]; c: string | null };
    // Bản cũ lưu thẳng mảng tài khoản.
    return Array.isArray(raw) ? { provider: data.provider as string, accounts: raw, channelId: null } : { provider: data.provider as string, accounts: raw.a, channelId: raw.c ?? null };
  } catch {
    return null;
  }
}

export async function deletePending(admin: SupabaseClient, id: string): Promise<void> {
  await admin.from("oauth_pending").delete().eq("id", id);
}
