import type { SupabaseClient } from "@supabase/supabase-js";

/** Truy cập bảng `notify_channels` (service role). Người nhận được tìm theo EMAIL (chữ thường). */

export async function chatIdForEmail(admin: SupabaseClient, email: string): Promise<string | null> {
  const { data } = await admin.from("notify_channels").select("chat_id").eq("kind", "telegram").eq("email", email.toLowerCase()).limit(1);
  const id = (data ?? [])[0]?.chat_id;
  return typeof id === "string" ? id : null;
}

/** Nối Telegram `chatId` vào người dùng `userId`. Telegram này đang nối với tài khoản khác thì chuyển sang tài khoản này. */
export async function linkTelegram(admin: SupabaseClient, userId: string, chatId: string, label: string): Promise<boolean> {
  const { data: u } = await admin.auth.admin.getUserById(userId);
  const email = u.user?.email?.toLowerCase();
  if (!email) return false;
  await admin.from("notify_channels").delete().eq("kind", "telegram").or(`user_id.eq.${userId},chat_id.eq.${chatId}`);
  const { error } = await admin.from("notify_channels").insert({ user_id: userId, email, kind: "telegram", chat_id: chatId, label: label.slice(0, 120) });
  return !error;
}

/** Bỏ liên kết của một cuộc trò chuyện (người dùng gõ /stop hoặc đã chặn bot). Trả số dòng đã xoá. */
export async function unlinkChat(admin: SupabaseClient, chatId: string): Promise<number> {
  const { data } = await admin.from("notify_channels").delete().eq("kind", "telegram").eq("chat_id", chatId).select("id");
  return (data ?? []).length;
}
