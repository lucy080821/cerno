import { nextRunAt, type ReportFrequency } from "@dashboard/schema";
import type { MailMessage, SendResult } from "@/lib/server/mail";
import type { TelegramSend } from "@/lib/server/telegram/api";
import { composeReport, createComposeCaches, type ComposeCaches, type ComposeDeps, type ComposeMeta, type ComposeResult, type ReportConfig } from "./compose";

/**
 * Chạy các báo cáo đến hạn (gọi từ cron). Mỗi lượt: nhận tối đa `limit` đăng ký (đã "thuê" 30 phút trong DB nên cron chạy
 * chồng không gửi trùng) → xử lý TUẦN TỰ từng người nhận → ghi nhật ký → đặt lại lịch kế tiếp.
 * Một người lỗi không làm hỏng người khác. Mọi phụ thuộc được truyền vào để kiểm thử không cần DB/SMTP/AI.
 */

export const MAX_PER_RUN = 20;
/** Gửi thất bại lần đầu thì thử lại sau 1 giờ; thất bại lần nữa thì bỏ qua kỳ này, đợi kỳ sau. */
export const RETRY_MARKER = "Gửi thất bại, sẽ thử lại sau 1 giờ.";
const RETRY_MS = 3_600_000;

export interface DueSub {
  id: string;
  /** null = báo cáo của cả cửa hàng (không gắn dashboard). */
  dashboard_id: string | null;
  workspace_id?: string | null;
  recipient_email: string;
  recipient_name: string;
  prompt: string;
  frequency: ReportFrequency;
  weekday: number | null;
  month_day: number | null;
  hour_vn: number;
  widget_ids: string[];
  include_images: boolean;
  link_mode: "view_link" | "login";
  /** Thiếu ở dữ liệu cũ (trước migration 0016) = compare. */
  report_type?: "compare" | "overview";
  /** Kênh gửi (migration 0031); thiếu hoặc rỗng = chỉ email. */
  channels?: string[] | null;
  /** Báo cáo theo workspace: subdomain đặt báo cáo (migration 0028). */
  vertical?: string | null;
  last_error: string | null;
}

export interface LogEntry {
  kind: "report";
  ref_id: string;
  dashboard_id: string | null;
  workspace_id?: string | null;
  recipient: string;
  status: "sent" | "failed" | "skipped";
  channel?: "email" | "telegram";
  error?: string;
  meta: Record<string, unknown>;
}

export interface FinishPatch {
  next_run_at?: string | null;
  last_sent_at?: string;
  last_error?: string | null;
  enabled?: boolean;
}

export interface RunDeps {
  compose: ComposeDeps;
  /** Ráp báo cáo theo cửa hàng (đăng ký không gắn dashboard). Thiếu thì các đăng ký đó báo lỗi. */
  composeStore?(workspaceId: string, cfg: ReportConfig, opts: { now: Date; caches: ComposeCaches; unsubscribeUrl: string }): Promise<ComposeResult>;
  claim(limit: number): Promise<DueSub[]>;
  isOptedOut(email: string, subId: string): Promise<boolean>;
  send(m: MailMessage): Promise<SendResult>;
  /** Còn được gửi thêm email hôm nay không (hạn mức email theo gói). Bỏ trống = không giới hạn. */
  mailAllowed?(scope: { dashboardId: string | null; workspaceId: string | null }): Promise<boolean>;
  /** Telegram (tuỳ chọn): cuộc trò chuyện đã nối cho một email; gửi chữ thuần; bỏ liên kết khi người dùng đã chặn bot. */
  telegramChat?(email: string): Promise<string | null>;
  sendChat?(chatId: string, text: string): Promise<TelegramSend>;
  forgetChat?(chatId: string): Promise<void>;
  log(e: LogEntry): Promise<void>;
  finish(id: string, patch: FinishPatch): Promise<void>;
  /** Link huỷ nhận cho một đăng ký, hoặc null nếu chưa cấu hình UNSUBSCRIBE_SECRET (khi đó KHÔNG được gửi). */
  unsubscribeLinks(sub: DueSub): { pageUrl: string; apiUrl: string } | null;
  now(): Date;
}

export interface RunSummary {
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : "Lỗi không xác định").slice(0, 300);

export async function runDueReports(deps: RunDeps, limit = MAX_PER_RUN): Promise<RunSummary> {
  const subs = await deps.claim(Math.max(1, Math.min(limit, MAX_PER_RUN)));
  const sum: RunSummary = { claimed: subs.length, sent: 0, failed: 0, skipped: 0 };
  const caches = createComposeCaches();

  for (const sub of subs) {
    const base = { kind: "report" as const, ref_id: sub.id, dashboard_id: sub.dashboard_id, ...(sub.dashboard_id ? {} : { workspace_id: sub.workspace_id ?? null }), recipient: sub.recipient_email };
    const next = () => nextRunAt({ frequency: sub.frequency, weekday: sub.weekday, month_day: sub.month_day, hour_vn: sub.hour_vn }, deps.now()).toISOString();
    try {
      if (await deps.isOptedOut(sub.recipient_email, sub.id)) {
        await deps.log({ ...base, status: "skipped", meta: { reason: "optout" } });
        await deps.finish(sub.id, { enabled: false, next_run_at: null });
        sum.skipped++;
        continue;
      }

      const links = deps.unsubscribeLinks(sub);
      if (!links) {
        // Không có link huỷ nhận hợp lệ thì không gửi (quy tắc: luôn có link huỷ nhận).
        await deps.log({ ...base, status: "failed", error: "Chưa cấu hình UNSUBSCRIBE_SECRET", meta: {} });
        await deps.finish(sub.id, { last_error: "Máy chủ chưa cấu hình link huỷ nhận.", next_run_at: next() });
        sum.failed++;
        continue;
      }

      // Hạn mức email mỗi ngày của workspace (theo gói): hết thì bỏ qua báo cáo kỳ này, ghi rõ lý do.
      if (deps.mailAllowed && !(await deps.mailAllowed({ dashboardId: sub.dashboard_id, workspaceId: sub.workspace_id ?? null }))) {
        await deps.log({ ...base, status: "skipped", meta: { reason: "daily_limit" } });
        await deps.finish(sub.id, { last_error: "Đã đạt giới hạn email trong ngày của gói; báo cáo kỳ này bị bỏ qua.", next_run_at: next() });
        sum.skipped++;
        continue;
      }

      const opts = { now: deps.now(), caches, unsubscribeUrl: links.pageUrl };
      const r: ComposeResult = sub.dashboard_id
        ? await composeReport(deps.compose, sub.dashboard_id, sub, opts)
        : sub.workspace_id && deps.composeStore
          ? await deps.composeStore(sub.workspace_id, sub, opts)
          : { ok: false, error: "Không tìm thấy phạm vi của báo cáo." };
      if (!r.ok) {
        const gone = r.error.includes("không còn tồn tại");
        await deps.log({ ...base, status: "failed", error: r.error, meta: {} });
        await deps.finish(sub.id, gone ? { enabled: false, next_run_at: null, last_error: r.error } : { last_error: r.error, next_run_at: next() });
        sum.failed++;
        continue;
      }

      const channels = sub.channels?.length ? sub.channels : ["email"];
      const wantEmail = channels.includes("email");
      const meta: Record<string, unknown> = { ...(r.meta satisfies ComposeMeta) };
      let anyOk = false;
      let mailFailed: SendResult | null = null;

      if (wantEmail) {
        const sent = await deps.send({
          to: sub.recipient_email,
          subject: r.email.subject,
          html: r.email.html,
          text: r.email.text,
          images: r.images,
          headers: { "List-Unsubscribe": `<${links.apiUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        });
        if (sent.ok) {
          await deps.log({ ...base, status: "sent", meta });
          anyOk = true;
        } else mailFailed = sent;
      }

      // Telegram: chỉ khi người nhận đã nối Telegram; không nối thì ghi "skipped" và báo cáo vẫn đi bằng email.
      if (channels.includes("telegram") && deps.telegramChat && deps.sendChat) {
        const chatId = await deps.telegramChat(sub.recipient_email);
        if (!chatId) {
          await deps.log({ ...base, channel: "telegram", status: "skipped", meta: { reason: "telegram_not_linked" } });
        } else {
          const t = await deps.sendChat(chatId, r.chat);
          await deps.log({ ...base, channel: "telegram", status: t.ok ? "sent" : "failed", ...(t.ok ? {} : { error: t.code === "blocked" ? "Người nhận đã chặn bot Telegram." : "Không gửi được tin Telegram." }), meta: t.ok ? {} : { code: t.code } });
          if (t.ok) anyOk = true;
          else if (t.code === "blocked") await deps.forgetChat?.(chatId).catch(() => {});
        }
      }

      if (anyOk && !mailFailed) {
        await deps.finish(sub.id, { last_sent_at: deps.now().toISOString(), last_error: null, next_run_at: next() });
        sum.sent++;
      } else if (anyOk && mailFailed) {
        // Telegram đã đi nhưng email lỗi: coi là đã gửi (tránh gửi trùng Telegram khi thử lại), ghi lỗi email để người dùng thấy.
        await deps.log({ ...base, status: "failed", error: "Không gửi được email.", meta: { ...meta, code: mailFailed.ok ? undefined : mailFailed.code } });
        await deps.finish(sub.id, { last_sent_at: deps.now().toISOString(), last_error: "Đã gửi qua Telegram nhưng không gửi được email.", next_run_at: next() });
        sum.sent++;
      } else {
        const code = mailFailed && !mailFailed.ok ? mailFailed.code : "send_failed";
        const notConfigured = code === "not_configured";
        const error = notConfigured ? "Máy chủ chưa cấu hình gửi email." : wantEmail ? "Không gửi được email." : "Không gửi được tin nhắn: người nhận chưa kết nối Telegram.";
        if (wantEmail) await deps.log({ ...base, status: "failed", error, meta: { ...meta, code } });
        // Lỗi tạm thời (SMTP): thử lại sau 1 giờ một lần; lỗi cấu hình hoặc lỗi lặp lại: đợi kỳ sau.
        const retry = wantEmail && !notConfigured && sub.last_error !== RETRY_MARKER;
        await deps.finish(sub.id, {
          last_error: retry ? RETRY_MARKER : error,
          next_run_at: retry ? new Date(deps.now().getTime() + RETRY_MS).toISOString() : next(),
        });
        sum.failed++;
      }
    } catch (e) {
      sum.failed++;
      try {
        await deps.log({ ...base, status: "failed", error: msg(e), meta: {} });
        await deps.finish(sub.id, { last_error: msg(e), next_run_at: next() });
      } catch {
        /* không ghi được trạng thái: lần "thuê" 30 phút sẽ hết hạn và dòng được nhận lại */
      }
    }
  }
  return sum;
}
