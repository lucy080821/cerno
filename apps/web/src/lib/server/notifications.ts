import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_LIMITS } from "@/lib/limits";
import { autoNotices, sortNotices, type AnnouncementRow, type NoticeData, type NotificationItem } from "@/lib/notifications";
import { getProvider } from "@/lib/oauth/registry";
import { CHANNEL_PROVIDERS } from "@/lib/plan";
import { REMIND_DAYS } from "@/lib/server/billing/service";
import { planForWorkspace } from "@/lib/server/plan";
import { EXPIRY_NOTICE_DAYS } from "@/lib/server/publish/notices";
import { storageUsed } from "@/lib/server/publish/quota";

const DAY = 86_400_000;
/** Bài lỗi cũ hơn thì thôi nhắc ở chuông (vẫn còn ở tab Trạng thái). */
const FAILED_DAYS = 14;

/** Mọi thông báo của một người, đã đánh dấu đọc hay chưa. Chưa chạy migration 0053 thì trả rỗng. `workspaceId` phải là workspace của chính họ. */
export async function loadNotifications(admin: SupabaseClient, userId: string, workspaceId: string | null): Promise<NotificationItem[]> {
  const { data, error } = await admin.rpc("announcements_for", { p_user: userId });
  if (error) {
    console.warn("[notifications]", error.message);
    return [];
  }
  const news = ((data ?? []) as AnnouncementRow[]).map((a) => ({ key: `a:${a.id}`, kind: a.kind, title: a.title, body: a.body, title_en: a.title_en, body_en: a.body_en, link: a.link, at: a.publish_at }));
  const items = sortNotices([...news, ...(workspaceId ? autoNotices(await noticeData(admin, userId, workspaceId)) : [])]);
  if (!items.length) return [];
  const { data: reads } = await admin.from("notification_reads").select("key").eq("user_id", userId).in("key", items.map((i) => i.key));
  const read = new Set((reads ?? []).map((r) => r.key as string));
  return items.map((i) => ({ ...i, read: read.has(i.key) }));
}

/** Mỗi phần hỏng thì chỉ thiếu phần đó. */
async function noticeData(admin: SupabaseClient, userId: string, ws: string): Promise<NoticeData> {
  const now = Date.now();
  const inDays = (n: number) => new Date(now + n * DAY).toISOString();
  const refreshless = CHANNEL_PROVIDERS.filter((p) => getProvider(p)?.refreshless);
  const cols = "id, provider, account_name, status, access_expires_at, updated_at";
  const [failed, revoked, expiring, used, plan, w] = await Promise.all([
    admin.from("social_posts").select("id, platform, title, last_error, updated_at, social_videos(title)").eq("workspace_id", ws).eq("status", "failed").is("next_attempt_at", null).gte("updated_at", inDays(-FAILED_DAYS)).order("updated_at", { ascending: false }).limit(10),
    admin.from("oauth_connections").select(cols).eq("workspace_id", ws).eq("status", "revoked").in("provider", [...CHANNEL_PROVIDERS]),
    admin.from("oauth_connections").select(cols).eq("workspace_id", ws).eq("status", "active").in("provider", refreshless).lt("access_expires_at", inDays(EXPIRY_NOTICE_DAYS)),
    storageUsed(admin, ws),
    planForWorkspace(ws),
    admin.from("workspaces").select("owner_id, plan, plan_until").eq("id", ws).maybeSingle(),
  ]);
  const until = w.data?.plan === "paid" && w.data.owner_id === userId ? (w.data.plan_until as string | null) : null;
  return {
    failed: (failed.data ?? []) as unknown as NoticeData["failed"],
    connections: [...(revoked.data ?? []), ...(expiring.data ?? [])] as NoticeData["connections"],
    storagePercent: used === null ? null : Math.floor((used / PLAN_LIMITS[plan].storageBytes) * 100),
    planUntil: until && Date.parse(until) > now && Date.parse(until) <= now + REMIND_DAYS * DAY ? until : null,
  };
}
