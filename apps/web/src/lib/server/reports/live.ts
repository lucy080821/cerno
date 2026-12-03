import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { callAnthropic } from "@/lib/server/ai/anthropic";
import { callGroq } from "@/lib/server/ai/groq";
import { QUOTA_MESSAGES, recordPaid, releasePaid, reservePaid } from "@/lib/server/ai/quota";
import { parseOrder, routeChat } from "@/lib/server/ai/router";
import type { ProviderOutcome, ProviderRequest } from "@/lib/server/ai/types";
import { sendMail } from "@/lib/server/mail";
import { sendTelegram } from "@/lib/server/telegram/api";
import { telegramConfigured } from "@/lib/server/telegram/config";
import { chatIdForEmail, unlinkChat } from "@/lib/server/telegram/store";
import { createNotifyToken, unsubscribeApiUrl, unsubscribeConfigured, unsubscribePageUrl } from "@/lib/server/notify/unsubscribe";
import { executeQuery } from "@/lib/server/query-service";
import { getSourceMeta } from "@/lib/server/row-cache";
import { insightsForSource } from "@/lib/server/vertical-insights";
import { mailAllowedForScope, planForDashboard, planForWorkspace } from "@/lib/server/plan";
import { composeStoreReport, type StoreComposeDeps } from "@/lib/server/workspace-notify/report-compose";
import { loadStoreInfo, storeSummarize } from "@/lib/server/workspace-notify/store-data";
import { composeVerticalReport, isReportVertical, type VerticalComposeDeps } from "@/lib/server/workspace-notify/vertical-compose";
import { isOrdersSource } from "@/lib/notify/vertical-scope";
import type { ColumnInfo } from "@dashboard/schema";
import { appHref, configuredRootDomain } from "@/lib/verticals/registry";
import type { ReportConfig, ComposeCaches as Caches, ComposeResult } from "./compose";
import type { ComposeDeps, LoadedDashboard } from "./compose";
import type { DueSub, RunDeps } from "./run-due";

/** Nối các phụ thuộc thật (DB service role, AI, truy vấn) cho báo cáo. Chỉ chạy ở server. */

/** Gọi AI qua router (Groq trước, Anthropic dự phòng) và tính vào hạn mức của `userId` (chủ workspace). */
export function liveChat(userId: string): (req: ProviderRequest) => Promise<ProviderOutcome> {
  const groqKey = process.env.GROQ_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  return async (req) => {
    if (!groqKey && !anthropicKey) {
      return { ok: false, provider: "groq", status: 503, body: { error: "Chưa cấu hình AI trên máy chủ." }, fallbackable: false };
    }
    return routeChat(userId, req, {
      groq: groqKey ? (r) => callGroq(groqKey, r) : undefined,
      anthropic: anthropicKey ? (r, onUsage) => callAnthropic(anthropicKey, r, onUsage) : undefined,
      order: parseOrder(process.env.AI_PROVIDER_ORDER),
      reserve: reservePaid,
      release: releasePaid,
      record: recordPaid,
      quotaMessages: QUOTA_MESSAGES,
    });
  };
}

/** Đọc dashboard bằng service role. Chỉ gọi SAU khi đã kiểm quyền người dùng (xem trước/gửi thử) hoặc từ cron. */
export async function loadDashboard(id: string): Promise<LoadedDashboard | null> {
  const admin = createAdminClient();
  const { data: d } = await admin.from("dashboards").select("id, name, doc, workspace_id").eq("id", id).maybeSingle();
  if (!d) return null;
  const { data: ws } = await admin.from("workspaces").select("owner_id").eq("id", d.workspace_id).maybeSingle();
  if (!ws) return null;

  // Chỉ cho đọc nguồn thuộc CHÍNH workspace của dashboard (người được mời quyền sửa có thể đã thêm id nguồn của người khác vào doc).
  const sources = ((d.doc as { sources?: { id?: unknown; type?: unknown }[] })?.sources ?? [])
    .filter((s) => (s?.type === "google_sheets" || s?.type === "upload") && typeof s.id === "string")
    .map((s) => s.id as string);
  let updatedAt: string | null = null;
  if (sources.length) {
    const { data: own } = await admin.from("data_sources").select("id, last_synced_at").in("id", sources).eq("workspace_id", d.workspace_id);
    if ((own ?? []).length !== new Set(sources).size) throw new Error("Dashboard dùng nguồn dữ liệu không thuộc workspace của nó.");
    for (const r of own ?? []) if (r.last_synced_at && (!updatedAt || r.last_synced_at > updatedAt)) updatedAt = r.last_synced_at;
  }
  return { id: d.id, name: d.name, doc: d.doc, ownerId: ws.owner_id, updatedAt };
}

/** Chạy truy vấn gộp trên nguồn (có cache theo phiên bản dữ liệu). Chỉ gọi sau khi đã kiểm quyền/workspace của nguồn. */
export const liveExec: ComposeDeps["exec"] = async (sourceId, spec) => {
  const meta = await getSourceMeta(sourceId);
  if (!meta) throw new Error("Không tìm thấy nguồn dữ liệu.");
  return executeQuery(sourceId, meta, spec);
};

export function liveComposeDeps(origin: string): ComposeDeps {
  return {
    loadDashboard,
    exec: liveExec,
    chat: liveChat,
    // AI viết báo cáo chỉ có ở gói trả phí; gói miễn phí nhận bảng số + ảnh.
    aiAllowed: async (_ownerId, dashboardId) => (await planForDashboard(dashboardId))?.plan === "paid",
    viewToken: async (dashboardId) => {
      const { data } = await createAdminClient().from("dashboard_links").select("token").eq("dashboard_id", dashboardId).maybeSingle();
      return data?.token ?? null;
    },
    origin,
  };
}

/** Phụ thuộc thật cho báo cáo theo cửa hàng (không gắn dashboard). */
export function liveStoreDeps(origin: string): StoreComposeDeps {
  return {
    loadStore: loadStoreInfo,
    summarize: storeSummarize,
    chat: liveChat,
    // AI viết báo cáo chỉ có ở gói trả phí; gói miễn phí nhận bảng số + ảnh.
    aiAllowed: async (_ownerId, workspaceId) => (await planForWorkspace(workspaceId)) === "paid",
    origin,
  };
}

/** Phụ thuộc thật cho báo cáo của subdomain không bán hàng (ad/social/digital). */
export function liveVerticalDeps(origin: string): VerticalComposeDeps {
  return {
    async loadWorkspace(workspaceId) {
      const admin = createAdminClient();
      const { data: ws } = await admin.from("workspaces").select("owner_id").eq("id", workspaceId).maybeSingle();
      if (!ws) return null;
      const { data } = await admin
        .from("data_sources")
        .select("id, name, sheet_name, spreadsheet_id, columns, last_synced_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(40);
      const rows = (data ?? []).filter((r) => !isOrdersSource(r as { spreadsheet_id: string | null; sheet_name: string | null }) && Array.isArray(r.columns));
      const times = rows.map((r) => r.last_synced_at as string | null).filter((t): t is string => !!t).sort();
      return {
        ownerId: ws.owner_id as string,
        updatedAt: times.at(-1) ?? null,
        sources: rows.map((r) => ({
          id: r.id as string,
          name: (r.name as string | null) || (r.sheet_name as string | null) || "Nguồn dữ liệu",
          columns: (r.columns as { name: string; type: string }[]).map((c) => ({ name: c.name, type: c.type })) as ColumnInfo[],
        })),
      };
    },
    exec: liveExec,
    chat: liveChat,
    aiAllowed: async (_ownerId, workspaceId) => (await planForWorkspace(workspaceId)) === "paid",
    origin,
    insightReport: (sourceId, workspaceId, columns, vertical) => insightsForSource(sourceId, workspaceId, columns, vertical),
    openUrl(vertical) {
      try {
        const u = new URL(origin);
        return appHref(vertical, "/dashboards", { protocol: u.protocol, hostname: u.hostname, port: u.port }, configuredRootDomain()) ?? `${origin}/dashboards`;
      } catch {
        return `${origin}/dashboards`;
      }
    },
  };
}

/** Báo cáo theo workspace (không gắn dashboard): bán hàng (mặc định) hoặc subdomain ad/social/digital theo `cfg.vertical`. */
export function composeWorkspaceReport(
  origin: string,
  workspaceId: string,
  cfg: ReportConfig,
  opts: { now: Date; caches: Caches; unsubscribeUrl: string },
): Promise<ComposeResult> {
  return isReportVertical(cfg.vertical)
    ? composeVerticalReport(liveVerticalDeps(origin), workspaceId, cfg.vertical, cfg, opts)
    : composeStoreReport(liveStoreDeps(origin), workspaceId, cfg, opts);
}

/** Phụ thuộc cho cron: nhận báo cáo đến hạn, gửi mail thật, ghi nhật ký và lịch. */
export function liveRunDeps(origin: string): RunDeps {
  const admin = createAdminClient();
  return {
    compose: liveComposeDeps(origin),
    composeStore: (workspaceId, cfg, opts) => composeWorkspaceReport(origin, workspaceId, cfg, opts),
    async claim(limit) {
      const { data, error } = await admin.rpc("claim_due_reports", { p_limit: limit });
      if (error) throw new Error(`claim_due_reports: ${error.message}`);
      return (data ?? []) as DueSub[];
    },
    async isOptedOut(email, subId) {
      const { data } = await admin
        .from("notification_optouts")
        .select("id")
        .eq("email", email.toLowerCase())
        .eq("ref_kind", "report")
        .or(`ref_id.is.null,ref_id.eq.${subId}`)
        .limit(1);
      return (data ?? []).length > 0;
    },
    send: sendMail,
    mailAllowed: (scope) => mailAllowedForScope(scope),
    ...(telegramConfigured()
      ? {
          telegramChat: (email: string) => chatIdForEmail(admin, email),
          sendChat: (chatId: string, text: string) => sendTelegram(chatId, text),
          forgetChat: async (chatId: string) => void (await unlinkChat(admin, chatId)),
        }
      : {}),

    async log(e) {
      const { channel, ...rest } = e;
      await admin.from("notification_log").insert({ ...rest, channel: channel ?? "email" });
    },
    async finish(id, patch) {
      await admin.from("report_subscriptions").update(patch).eq("id", id);
    },
    unsubscribeLinks(sub: DueSub) {
      if (!unsubscribeConfigured()) return null;
      const token = createNotifyToken({ k: "report", r: sub.id, e: sub.recipient_email, a: "unsub" });
      return { pageUrl: unsubscribePageUrl(origin, token), apiUrl: unsubscribeApiUrl(origin, token) };
    },
    now: () => new Date(),
  };
}
