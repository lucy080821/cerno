import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_LIMITS } from "@/lib/limits";
import { CHANNEL_PROVIDERS, formatBytes, startOfDayVn, type Plan } from "@/lib/plan";
import { parseMediaSettings, type MailPrefs } from "@/lib/publish/media-settings";
import { PLATFORM_NAME, providerPlatform, type Platform, type PostStats } from "@/lib/publish/types";
import type { MailMessage } from "@/lib/server/mail";
import { toEn } from "@/lib/server/mail/bilingual";
import { dailyMail, gapMail, publishedMail, revokedMail, storageMail, stuckMail, weeklyMail, type PostLine } from "@/lib/server/mail/publish-mail";
import { planForWorkspace } from "@/lib/server/plan";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** Cron ngừng chạy một lúc thì vẫn gửi bù trong bấy nhiêu giờ sau giờ đã chọn. */
const CATCH_UP_HOURS = 3;
/** Nhật ký giữ bấy nhiêu ngày (dài hơn mọi khoảng chống trùng bên dưới). */
const LOG_DAYS = 90;
export const STORAGE_LEVELS = [95, 80] as const;

type PostRow = {
  id: string;
  workspace_id: string;
  platform: Platform;
  title: string | null;
  scheduled_at: string | null;
  published_at: string | null;
  remote_url: string | null;
  notice: string | null;
  stats: PostStats | null;
  social_videos: { title: string | null } | null;
  oauth_connections: { account_name: string | null } | null;
};
const POST_COLS = "id, workspace_id, platform, title, scheduled_at, published_at, remote_url, notice, stats, social_videos(title), oauth_connections(account_name)";

const line = (p: PostRow, at: string | null, extra?: PostLine["extra"]): PostLine => ({
  platform: PLATFORM_NAME[p.platform],
  title: p.title || p.social_videos?.title || "",
  account: p.oauth_connections?.account_name ?? null,
  at,
  extra,
});

const groupBy = <T extends { workspace_id: string }>(rows: T[]) => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.workspace_id, [...(m.get(r.workspace_id) ?? []), r]);
  return m;
};

/**
 * Các email báo tự chọn ở trang Cài đặt (ngoài bài lỗi và sắp hết hạn, xem notices.ts). Chạy mỗi lượt cron.
 * Chống trùng: ghi `media_mail_log` TRƯỚC khi gửi (khoá chính nên hai cron chạy chồng chỉ một bên nhận), gửi hỏng thì xoá để lượt sau gửi lại.
 * Chưa chạy migration 0052 thì không ghi được nhật ký nên không gửi gì.
 */
export async function runMailOptions(a: {
  admin: SupabaseClient;
  sendMail: (m: MailMessage) => Promise<{ ok: boolean }>;
  origin: string;
  now?: Date;
  planOf?: (workspaceId: string) => Promise<Plan>;
}): Promise<{ sent: number; failed: number }> {
  const { admin, origin } = a;
  const now = a.now ?? new Date();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const out = { sent: 0, failed: 0 };

  const { error: noTable } = await admin.from("media_mail_log").delete().lt("created_at", ago(LOG_DAYS * DAY));
  if (noTable) return out;

  const prefsCache = new Map<string, MailPrefs | null>();
  /** null = không đọc được cài đặt: bỏ qua lượt này thay vì gửi loại có thể đã tắt. */
  async function prefsOf(ws: string): Promise<MailPrefs | null> {
    if (!prefsCache.has(ws)) {
      const { data, error } = await admin.from("media_settings").select("settings").eq("workspace_id", ws).maybeSingle();
      prefsCache.set(ws, error ? null : parseMediaSettings(data?.settings).mail);
    }
    return prefsCache.get(ws)!;
  }

  /** Nhận các khoá CHƯA báo rồi gửi một thư cho chúng. `build` trả null = không có gì để nói (vẫn tính là đã xét). */
  async function deliver(ws: string, kind: string, keys: string[], build: (to: string, fresh: Set<string>) => Promise<MailMessage | null> | MailMessage | null) {
    const { data, error } = await admin
      .from("media_mail_log")
      .upsert(keys.map((key) => ({ workspace_id: ws, kind, key })), { onConflict: "workspace_id,kind,key", ignoreDuplicates: true })
      .select("key");
    const fresh = (data ?? []).map((r) => r.key as string);
    if (error || !fresh.length) return;
    try {
      const { data: w } = await admin.from("workspaces").select("owner_id").eq("id", ws).maybeSingle();
      const { data: owner } = await admin.auth.admin.getUserById(w?.owner_id as string);
      const to = owner?.user?.email;
      if (!to) throw new Error("no_email");
      const m = await build(to, new Set(fresh));
      if (!m) return;
      if (!(await a.sendMail(m)).ok) throw new Error("send_failed");
      out.sent++;
    } catch {
      out.failed++;
      await admin.from("media_mail_log").delete().eq("workspace_id", ws).eq("kind", kind).in("key", fresh);
    }
  }

  const rows = async <T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
    const { data, error } = await q;
    if (error) throw new Error("query_failed");
    return (data ?? []) as T[];
  };
  /** Mỗi loại tự chịu lỗi của mình: một truy vấn hỏng không chặn các email khác. */
  const step = async (f: () => Promise<void>) => {
    try {
      await f();
    } catch {
      out.failed++;
    }
  };

  // Vừa đăng xong (hoặc chỉ những bài có ghi chú, vd bị để riêng tư).
  await step(async () => {
    const posts = await rows<PostRow>(admin.from("social_posts").select(POST_COLS).eq("status", "published").gte("published_at", ago(2 * HOUR)).order("published_at"));
    for (const [ws, all] of groupBy(posts)) {
      const prefs = await prefsOf(ws);
      const list = prefs?.published ? all : prefs?.notice ? all.filter((p) => p.notice) : [];
      const key = (p: PostRow) => `${p.id}:${p.published_at}`;
      if (list.length)
        await deliver(ws, "published", list.map(key), (to, fresh) =>
          publishedMail(to, list.filter((p) => fresh.has(key(p))).map((p) => line(p, p.published_at, { vi: [p.notice, p.remote_url].filter(Boolean).join(" "), en: [p.notice && toEn(p.notice), p.remote_url].filter(Boolean).join(" ") })), origin),
        );
    }
  });

  // Quá giờ hẹn hơn 1 tiếng mà vẫn chưa xong ("processing" không tính: nền tảng xử lý lâu, quá 3 giờ sẽ thành bài lỗi).
  await step(async () => {
    const posts = await rows<PostRow>(admin.from("social_posts").select(POST_COLS).in("status", ["scheduled", "publishing"]).gte("scheduled_at", ago(DAY)).lt("scheduled_at", ago(HOUR)).order("scheduled_at"));
    for (const [ws, list] of groupBy(posts)) {
      const key = (p: PostRow) => `${p.id}:${p.scheduled_at}`;
      if ((await prefsOf(ws))?.stuck) await deliver(ws, "stuck", list.map(key), (to, fresh) => stuckMail(to, list.filter((p) => fresh.has(key(p))).map((p) => line(p, p.scheduled_at)), origin));
    }
  });

  await step(async () => {
    type Conn = { id: string; workspace_id: string; provider: string; account_name: string | null; updated_at: string };
    const conns = await rows<Conn>(admin.from("oauth_connections").select("id, workspace_id, provider, account_name, updated_at").eq("status", "revoked").in("provider", [...CHANNEL_PROVIDERS]).gte("updated_at", ago(DAY)));
    for (const [ws, list] of groupBy(conns)) {
      const key = (c: Conn) => `${c.id}:${c.updated_at}`;
      if ((await prefsOf(ws))?.revoked)
        await deliver(ws, "revoked", list.map(key), (to, fresh) => revokedMail(to, list.filter((c) => fresh.has(key(c))).map((c) => ({ platform: PLATFORM_NAME[providerPlatform(c.provider)!], account: c.account_name })), origin));
    }
  });

  const vnNow = new Date(now.getTime() + 7 * HOUR);
  const vnHour = vnNow.getUTCHours();
  const today = vnNow.toISOString().slice(0, 10);

  // Dung lượng: mỗi mức một lần mỗi tháng, chỉ báo ban ngày.
  if (vnHour >= 8 && vnHour < 21)
    await step(async () => {
      const min = Math.min(...Object.values(PLAN_LIMITS).map((l) => l.storageBytes)) * 0.8;
      const list = await rows<{ workspace_id: string; used: number | string }>(admin.rpc("media_storage_above", { p_min: Math.floor(min) }));
      for (const r of list) {
        if (!(await prefsOf(r.workspace_id))?.storage) continue;
        const limit = PLAN_LIMITS[await (a.planOf ?? planForWorkspace)(r.workspace_id)].storageBytes;
        const percent = Math.floor((Number(r.used) / limit) * 100);
        const level = STORAGE_LEVELS.find((l) => percent >= l);
        if (level) await deliver(r.workspace_id, "storage", [`${level}:${today.slice(0, 7)}`], (to) => storageMail(to, { percent, used: formatBytes(Number(r.used)), limit: formatBytes(limit) }, origin));
      }
    });

  // Nhắc và tổng kết theo giờ người dùng chọn. shortcut: tối đa 1.000 workspace mỗi lượt (trần của PostgREST), cần phân trang khi vượt.
  await step(async () => {
    const list = await rows<{ workspace_id: string; settings: unknown }>(
      admin.from("media_settings").select("workspace_id, settings").or("settings->mail->>daily.eq.true,settings->mail->>gap.eq.true,settings->mail->>weekly.eq.true"),
    );
    for (const { workspace_id: ws, settings } of list) {
      const prefs = parseMediaSettings(settings).mail;
      if (vnHour < prefs.hour || vnHour >= prefs.hour + CATCH_UP_HOURS) continue;
      const posts = () => admin.from("social_posts").select(POST_COLS).eq("workspace_id", ws);
      const upTo = (ms: number) => new Date(now.getTime() + ms).toISOString();
      const count = async (status: string, col: string, from: string, to: string) => {
        const { count: c, error } = await admin.from("social_posts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("status", status).gte(col, from).lt(col, to);
        if (error) throw new Error("query_failed");
        return c ?? 0;
      };

      if (prefs.daily)
        await deliver(ws, "daily", [today], async (to) => {
          const end = new Date(Date.parse(startOfDayVn(now)) + DAY).toISOString();
          const list = await rows<PostRow>(posts().eq("status", "scheduled").gte("scheduled_at", now.toISOString()).lt("scheduled_at", end).order("scheduled_at"));
          return list.length ? dailyMail(to, list.map((p) => line(p, p.scheduled_at)), origin) : null;
        });

      if (prefs.weekly && vnNow.getUTCDay() === prefs.weekday)
        await deliver(ws, "weekly", [today], async (to) => {
          const [done, failed, upcoming] = await Promise.all([
            rows<PostRow>(posts().eq("status", "published").gte("published_at", ago(7 * DAY)).lt("published_at", now.toISOString())),
            count("failed", "scheduled_at", ago(7 * DAY), now.toISOString()),
            count("scheduled", "scheduled_at", now.toISOString(), upTo(7 * DAY)),
          ]);
          if (!done.length && !failed && !upcoming) return null;
          // Bài chưa có số liệu là CHƯA BIẾT, không phải 0 lượt xem.
          const seen = done.filter((p) => typeof p.stats?.views === "number").sort((x, y) => y.stats!.views! - x.stats!.views!);
          const views = seen.length ? seen.reduce((t, p) => t + p.stats!.views!, 0) : null;
          const top = seen.slice(0, 3).map((p) => line(p, p.published_at, { vi: `${p.stats!.views!.toLocaleString("vi-VN")} lượt xem`, en: `${p.stats!.views!.toLocaleString("en-US")} views` }));
          return weeklyMail(to, { published: done.length, failed, upcoming, views, top }, origin);
        });

      if (prefs.gap && !(await count("scheduled", "scheduled_at", now.toISOString(), upTo(prefs.gapDays * DAY)))) {
        // Khoá theo bài gần nhất: mỗi đợt trống chỉ nhắc một lần, hẹn thêm bài rồi trống lại thì nhắc tiếp.
        const [last] = await rows<{ scheduled_at: string | null }>(admin.from("social_posts").select("scheduled_at").eq("workspace_id", ws).not("scheduled_at", "is", null).order("scheduled_at", { ascending: false }).limit(1));
        await deliver(ws, "gap", [last?.scheduled_at ?? "none"], (to) => gapMail(to, prefs.gapDays, origin));
      }
    }
  });
  return out;
}
