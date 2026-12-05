import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { syncYoutubeAnalytics } from "@/lib/youtube/analytics-sync";

/**
 * Đồng bộ dữ liệu của một kết nối, theo nhà cung cấp. Nhà cung cấp chưa có bộ đồng bộ (TikTok Shop: mới có kết nối + token)
 * thì không có mục ở đây. Thêm bộ đồng bộ mới = thêm một dòng.
 */
const SYNCERS: Record<string, (admin: SupabaseClient, connectionId: string) => Promise<unknown>> = {
  google_youtube: syncYoutubeAnalytics,
};

export const canSync = (provider: string): boolean => Object.prototype.hasOwnProperty.call(SYNCERS, provider);

export async function syncConnection(admin: SupabaseClient, provider: string, connectionId: string): Promise<unknown> {
  if (!canSync(provider)) return null;
  return SYNCERS[provider]!(admin, connectionId);
}
