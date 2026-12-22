import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHANNEL_PROVIDERS } from "@/lib/plan";
import { getProvider } from "@/lib/oauth/registry";
import { parseMediaSettings } from "@/lib/publish/media-settings";
import { PLATFORM_NAME, providerPlatform, type Platform } from "@/lib/publish/types";
import type { MailMessage } from "@/lib/server/mail";
import { expiringMail, failedPostsMail } from "@/lib/server/mail/publish-mail";

/** Báo trước khi quyền đăng bài hết hạn bao nhiêu ngày. */
export const EXPIRY_NOTICE_DAYS = 7;

type FailedRow = { post_id: string; workspace_id: string; owner_id: string; platform: Platform; title: string; account_name: string | null; scheduled_at: string | null; reason: string | null };
type ExpiringRow = { connection_id: string; workspace_id: string; owner_id: string; provider: string; account_name: string | null; expires_at: string };

const byWorkspace = <T extends { workspace_id: string }>(rows: T[]): T[][] => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.workspace_id, [...(m.get(r.workspace_id) ?? []), r]);
  return [...m.values()];
};

/**
 * Email báo bài đăng lỗi hẳn và kết nối sắp hết hạn, gửi tới email đăng nhập của chủ workspace, gom một thư cho mỗi workspace mỗi lượt cron.
 * RPC nhận việc nguyên tử (không gửi trùng); gửi hỏng thì trả lại để lượt sau gửi. Loại email đã tắt thì vẫn nhận nhưng không gửi,
 * nên bật lại không bị dồn thư cũ. Chưa chạy migration 0051 thì bỏ qua.
 */
export async function runPublishNotices(a: { admin: SupabaseClient; sendMail: (m: MailMessage) => Promise<{ ok: boolean }>; origin: string }): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  const refreshless = CHANNEL_PROVIDERS.filter((p) => getProvider(p)?.refreshless);

  async function deliver<T extends { workspace_id: string; owner_id: string }>(rows: T[], pref: "failed" | "expiring", build: (to: string, rows: T[]) => MailMessage, release: (rows: T[]) => PromiseLike<unknown>) {
    for (const group of byWorkspace(rows)) {
      try {
        const { data, error } = await a.admin.from("media_settings").select("settings").eq("workspace_id", group[0]!.workspace_id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!parseMediaSettings(data?.settings).mail[pref]) continue;
        const { data: owner } = await a.admin.auth.admin.getUserById(group[0]!.owner_id);
        const to = owner?.user?.email;
        if (!to || !(await a.sendMail(build(to, group))).ok) throw new Error("send_failed");
        out.sent++;
      } catch {
        out.failed++;
        await release(group);
      }
    }
  }

  const failed = await a.admin.rpc("claim_failed_post_notices");
  await deliver(
    failed.error ? [] : ((failed.data ?? []) as FailedRow[]),
    "failed",
    (to, rows) => failedPostsMail(to, rows.map((r) => ({ platform: PLATFORM_NAME[r.platform], title: r.title, account: r.account_name, scheduledAt: r.scheduled_at, reason: r.reason })), a.origin),
    (rows) => a.admin.from("social_posts").update({ fail_notified_at: null }).in("id", rows.map((r) => r.post_id)),
  );
  const expiring = refreshless.length ? await a.admin.rpc("claim_expiring_connection_notices", { p_providers: refreshless, p_days: EXPIRY_NOTICE_DAYS }) : null;
  await deliver(
    !expiring || expiring.error ? [] : ((expiring.data ?? []) as ExpiringRow[]),
    "expiring",
    (to, rows) => expiringMail(to, rows.map((r) => ({ platform: PLATFORM_NAME[providerPlatform(r.provider)!], account: r.account_name, expiresAt: r.expires_at })), a.origin),
    (rows) => a.admin.from("oauth_connections").update({ expiry_notified_for: null }).in("id", rows.map((r) => r.connection_id)),
  );
  return out;
}
