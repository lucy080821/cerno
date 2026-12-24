import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TRIAL_KEY, trialDaysLeft } from "@/lib/admin/trial";
import { PLAN_LIMITS } from "@/lib/limits";
import { VIEW_LEVELS, autoNotices, sortNotices, type AnnouncementRow, type NoticeData, type NotificationItem } from "@/lib/notifications";
import { getProvider } from "@/lib/oauth/registry";
import { CHANNEL_PROVIDERS } from "@/lib/plan";
import { REMIND_DAYS } from "@/lib/server/billing/service";
import { planForWorkspace } from "@/lib/server/plan";
import { EXPIRY_NOTICE_DAYS } from "@/lib/server/publish/notices";
import { sttMinutesUsed, storageUsed } from "@/lib/server/publish/quota";
import { loadSttKey } from "@/lib/server/publish/stt";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";

const DAY = 86_400_000;
/** `sttMinutesUsed` cần một mã video để loại trừ: ở đây đếm hết. */
const NO_VIDEO = "00000000-0000-0000-0000-000000000000";
/** Việc cũ hơn thì thôi nhắc ở chuông (vẫn còn ở tab Trạng thái). */
const FAILED_DAYS = 14;

/** Mọi thông báo của một người, đã đánh dấu đọc hay chưa. Chưa chạy migration 0053 thì trả rỗng. `workspaceId` phải là workspace của chính họ. */
export async function loadNotifications(admin: SupabaseClient, { id: userId, created_at }: { id: string; created_at: string }, workspaceId: string | null): Promise<NotificationItem[]> {
  const { data, error } = await admin.rpc("announcements_for", { p_user: userId });
  if (error) {
    console.warn("[notifications]", error.message);
    return [];
  }
  const news = ((data ?? []) as AnnouncementRow[]).map((a) => ({ key: `a:${a.id}`, kind: a.kind, title: a.title, body: a.body, title_en: a.title_en, body_en: a.body_en, link: a.link, at: a.publish_at }));
  const items = [...news, ...(workspaceId ? autoNotices({ ...(await noticeData(admin, userId, workspaceId)), joinedAt: created_at }) : [])];
  if (!items.length) return [];
  const { data: reads } = await admin.from("notification_reads").select("key").eq("user_id", userId).in("key", items.map((i) => i.key));
  const read = new Set((reads ?? []).map((r) => r.key as string));
  return sortNotices(items.map((i) => ({ ...i, read: read.has(i.key) })));
}

/** Mỗi phần hỏng thì chỉ thiếu phần đó. */
async function noticeData(admin: SupabaseClient, userId: string, ws: string): Promise<Omit<NoticeData, "joinedAt">> {
  const now = Date.now();
  const inDays = (n: number) => new Date(now + n * DAY).toISOString();
  const refreshless = CHANNEL_PROVIDERS.filter((p) => getProvider(p)?.refreshless);
  const cols = "id, provider, account_name, status, access_expires_at, updated_at";
  const post = "id, platform, title, social_videos(title)";
  const published = `${post}, published_at, remote_url, notice, views:stats->views`;
  const posts = (select: string) => admin.from("social_posts").select(select).eq("workspace_id", ws);
  await ensureRuntimeConfig();
  const [failed, stuck, done, popular, analysis, revoked, expiring, used, stt, plan, w, pay, reviews] = await Promise.all([
    posts(`${post}, last_error, updated_at`).eq("status", "failed").is("next_attempt_at", null).gte("updated_at", inDays(-FAILED_DAYS)).order("updated_at", { ascending: false }).limit(10),
    posts(`${post}, scheduled_at`).in("status", ["scheduled", "publishing"]).gte("scheduled_at", inDays(-FAILED_DAYS)).lt("scheduled_at", inDays(-1 / 24)).order("scheduled_at", { ascending: false }).limit(10),
    // shortcut: tối đa 1.000 bài trong 14 ngày (trần của PostgREST), nhiều hơn thì tổng kết tuần đếm hụt; cần đếm bằng SQL khi có workspace đăng dày như vậy.
    posts(published).eq("status", "published").gte("published_at", inDays(-14)).order("published_at", { ascending: false }).limit(1000),
    posts(published).eq("status", "published").gte("published_at", inDays(-30)).gte("stats->views", VIEW_LEVELS.at(-1)!).order("published_at", { ascending: false }).limit(10),
    admin.from("social_videos").select("id, title, kind, analysis_error, analysis_started_at").eq("workspace_id", ws).eq("analysis_status", "failed").gte("analysis_started_at", inDays(-FAILED_DAYS)).order("analysis_started_at", { ascending: false }).limit(5),
    admin.from("oauth_connections").select(cols).eq("workspace_id", ws).eq("status", "revoked").in("provider", [...CHANNEL_PROVIDERS]),
    admin.from("oauth_connections").select(cols).eq("workspace_id", ws).eq("status", "active").in("provider", refreshless).lt("access_expires_at", inDays(EXPIRY_NOTICE_DAYS)),
    storageUsed(admin, ws),
    sttMinutesUsed(admin, ws, NO_VIDEO),
    planForWorkspace(ws),
    admin.from("workspaces").select("owner_id, plan, plan_until").eq("id", ws).maybeSingle(),
    admin.from("payments").select("id, paid_at").eq("workspace_id", ws).eq("status", "paid").gte("paid_at", inDays(-FAILED_DAYS)).order("paid_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("post_reviews").select("id, video_id, status, comment, schedule_error, decided_at, social_videos(title, kind)").eq("workspace_id", ws).gte("decided_at", inDays(-FAILED_DAYS)).order("decided_at", { ascending: false }).limit(10),
  ]);
  const owner = w.data?.owner_id === userId;
  const until = (w.data?.plan_until as string | null | undefined) ?? null;
  const untilMs = until ? Date.parse(until) : NaN;
  const bought = w.data?.plan === "paid" && (!until || untilMs > now);
  const trial = process.env[TRIAL_KEY];
  const trialLeft = trialDaysLeft(trial);
  const sttPercent = stt === null ? null : Math.floor((stt / PLAN_LIMITS[plan].sttMinutes) * 100);
  return {
    failed: (failed.data ?? []) as unknown as NoticeData["failed"],
    stuck: (stuck.data ?? []) as unknown as NoticeData["stuck"],
    published: (done.data ?? []) as unknown as NoticeData["published"],
    popular: (popular.data ?? []) as unknown as NoticeData["popular"],
    analysisFailed: (analysis.data ?? []) as NoticeData["analysisFailed"],
    connections: [...(revoked.data ?? []), ...(expiring.data ?? [])] as NoticeData["connections"],
    storagePercent: used === null ? null : Math.floor((used / PLAN_LIMITS[plan].storageBytes) * 100),
    reviews: (reviews.data ?? []) as unknown as NoticeData["reviews"],
    // Có key riêng thì không bị tính vào hạn mức này; chỉ tra key khi đã tới ngưỡng.
    sttPercent: sttPercent !== null && sttPercent >= 80 && (await loadSttKey(admin, userId))?.shared ? sttPercent : null,
    planUntil: owner && bought && untilMs <= now + REMIND_DAYS * DAY ? until : null,
    planExpired: owner && untilMs <= now && untilMs > now - 30 * DAY ? until : null,
    payment: owner && pay.data ? { id: pay.data.id as string, paid_at: pay.data.paid_at as string, until } : null,
    trialEnds: w.data && !bought && trialLeft !== null && trialLeft <= REMIND_DAYS ? trial!.trim() : null,
  };
}
