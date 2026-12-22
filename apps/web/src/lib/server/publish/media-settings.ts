import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseMediaSettings, type MediaSettings } from "@/lib/publish/media-settings";

/** Cài đặt của workspace; chưa chạy migration 0051 hoặc đọc lỗi thì trả mặc định (AI và email vẫn chạy như chưa cài gì). */
export async function loadMediaSettings(db: SupabaseClient, workspaceId: string): Promise<MediaSettings> {
  const { data } = await db.from("media_settings").select("settings").eq("workspace_id", workspaceId).maybeSingle();
  return parseMediaSettings(data?.settings);
}
