import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Chỉ chọn Telegram (không có Email) thì mọi người nhận phải đã nối Telegram, nếu không tin sẽ không tới ai.
 * Trả câu báo lỗi (tiếng Việt) hoặc null nếu hợp lệ. Có Email thì luôn hợp lệ.
 */
export async function telegramOnlyBlock(channels: readonly string[], recipients: readonly string[]): Promise<string | null> {
  if (channels.includes("email") || !channels.includes("telegram")) return null;
  const emails = [...new Set(recipients.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!emails.length) return null;
  const { data, error } = await createAdminClient().from("notify_channels").select("email").eq("kind", "telegram").in("email", emails);
  const linked = new Set(error ? [] : (data ?? []).map((r: { email: string }) => String(r.email).toLowerCase()));
  const missing = emails.filter((e) => !linked.has(e));
  if (!missing.length) return null;
  return missing.length === 1 && missing[0] === emails[0] && emails.length === 1
    ? "Bạn đang chỉ chọn Telegram nhưng người nhận chưa kết nối Telegram. Hãy kết nối Telegram trước hoặc bật thêm Email."
    : `Chưa gửi chỉ qua Telegram được vì ${missing.join(", ")} chưa kết nối Telegram. Hãy bật thêm Email hoặc nhờ họ kết nối Telegram bằng đúng email này.`;
}
