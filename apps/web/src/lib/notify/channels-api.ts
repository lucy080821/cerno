/** Gọi API kênh thông báo ngoài email (Telegram) của chính người dùng. */

export interface ChannelStatus {
  /** Máy chủ đã cấu hình bot Telegram. */
  configured: boolean;
  /** Tên biến môi trường còn thiếu trên máy chủ (rỗng nếu đủ). */
  missing?: string[];
  /** Chẩn đoán: biến TELEGRAM* tiến trình thật sự thấy (chỉ khi còn thiếu). */
  seen?: string[];
  /** Chưa chạy migration 0031. */
  migrationNeeded: boolean;
  email: string | null;
  telegram: { label: string; linkedAt: string } | null;
}

export async function fetchChannels(): Promise<ChannelStatus> {
  const res = await fetch("/api/notify/channels", { cache: "no-store" });
  if (!res.ok) throw new Error("Không đọc được kênh thông báo.");
  return (await res.json()) as ChannelStatus;
}

/** Link mở bot Telegram để nối (mã hết hạn sau 15 phút). */
export async function createTelegramLink(): Promise<{ url: string; expiresInMinutes: number }> {
  const res = await fetch("/api/notify/channels", { method: "POST" });
  const j = (await res.json().catch(() => ({}))) as { url?: string; expiresInMinutes?: number; error?: string };
  if (!res.ok || !j.url) throw new Error(j.error ?? "Không tạo được link kết nối.");
  return { url: j.url, expiresInMinutes: j.expiresInMinutes ?? 15 };
}

export async function disconnectTelegram(): Promise<void> {
  const res = await fetch("/api/notify/channels", { method: "DELETE" });
  if (!res.ok) throw new Error("Không ngắt được kết nối.");
}
