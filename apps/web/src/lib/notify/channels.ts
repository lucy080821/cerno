/** Kênh gửi thông báo. Người dùng chọn tự do: chỉ Email, chỉ Telegram hoặc cả hai (luôn có ít nhất một kênh). */
export type NotifyChannel = "email" | "telegram";

/** Chuẩn hoá danh sách kênh: bỏ giá trị lạ/trùng, giữ thứ tự email → telegram; rỗng thì mặc định email. */
export function normalizeChannels(v: readonly string[] | null | undefined): NotifyChannel[] {
  const out: NotifyChannel[] = [];
  if (v?.includes("email")) out.push("email");
  if (v?.includes("telegram")) out.push("telegram");
  return out.length ? out : ["email"];
}

/** Bật/tắt một kênh; không cho tắt kênh cuối cùng. */
export function toggleChannel(value: readonly string[], channel: NotifyChannel, on: boolean): NotifyChannel[] {
  const cur = new Set(normalizeChannels(value));
  if (on) cur.add(channel);
  else if (cur.size > 1) cur.delete(channel);
  return normalizeChannels([...cur]);
}
