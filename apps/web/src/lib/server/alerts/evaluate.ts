import {
  AlertDraft, nextAlertState, nextGroupState, MAX_GROUPS_LISTED,
  type AlertCondition, type AlertMetric, type AlertState, type GroupState, type Notify,
} from "@dashboard/schema";
import type { CalcFieldDef } from "@dashboard/chart-engine";
import type { InlineImage, MailMessage, SendResult } from "@/lib/server/mail";
import { buildAlertEmail, type AlertEmailInput, type AlertEmailKind } from "@/lib/server/mail/alert-email";
import { storeWording, STORE_NOUN, scopeWording } from "@/lib/server/mail/store-wording";
import type { TelegramSend } from "@/lib/server/telegram/api";
import { buildAlertChatText } from "@/lib/server/telegram/text";
import { alertChartPng } from "./chart";
import { computeAlert, computeSeries, summarize, verdictOf, type AlertComputation, type AlertSeries, type Executor } from "./compute";
import { conditionSentence, metricLabel, thresholdText } from "@/lib/alerts/describe";
import type { ExplainInput, ExplainResult } from "./explain";
import { spanLabel } from "./windows";
import { checkRule, type CalcInfo, type SourceInfo } from "./validate";

/**
 * Chạy luật cảnh báo: tính số liệu → đánh giá → quyết định có gửi thư không (trạng thái, thời gian chờ, tạm hoãn, theo nhóm) →
 * gửi email → ghi trạng thái. Gọi từ đồng bộ dữ liệu (luật thường) và từ cron (luật "không có dữ liệu mới").
 * Mọi phụ thuộc truyền vào (DB, SMTP, AI) nên kiểm thử được. Lỗi của MỘT luật không ảnh hưởng luật khác; hàm không ném lỗi ra ngoài.
 */

export interface RuleRow {
  id: string;
  /** null = luật của cả cửa hàng (đọc dữ liệu Đơn hàng đa kênh, không gắn dashboard). */
  dashboard_id: string | null;
  /** Workspace của luật. Thiếu ở dữ liệu cũ trước migration 0025 (khi đó luôn có dashboard_id). */
  workspace_id?: string | null;
  created_by: string;
  name: string;
  metric: unknown;
  condition: unknown;
  recipients: string[];
  /** Kênh gửi: thiếu hoặc rỗng = chỉ email (luật tạo trước khi có Telegram). */
  channels?: string[] | null;
  cooldown_minutes: number;
  notify_recover: boolean;
  enabled: boolean;
  snooze_until: string | null;
  last_state: AlertState;
  last_value: number | null;
  last_triggered_at: string | null;
  last_error: string | null;
  group_state: unknown;
}

/** Phạm vi của một luật: một dashboard, hoặc cả cửa hàng (dashboardId = null). */
export interface ScopeRef {
  dashboardId: string | null;
  workspaceId: string | null;
}

export const scopeOf = (r: Pick<RuleRow, "dashboard_id" | "workspace_id">): ScopeRef => ({ dashboardId: r.dashboard_id, workspaceId: r.workspace_id ?? null });
const scopeKey = (r: Pick<RuleRow, "dashboard_id" | "workspace_id">) => r.dashboard_id ?? `ws:${r.workspace_id ?? ""}`;

export interface AlertCtx {
  /** Tên hiện trong email: tên dashboard, hoặc tên cửa hàng với luật theo cửa hàng. */
  dashboardName: string;
  /** Link nút "Mở" trong email khi luật không gắn dashboard (mặc định trang Tổng quan). */
  openUrl?: string;
  /** Truy vấn riêng của phạm vi này (luật theo cửa hàng đọc dữ liệu đơn hàng đã kèm lãi). Thiếu = `deps.exec`. */
  exec?: Executor;
  ownerId: string;
  sources: SourceInfo[];
  calc: CalcInfo[];
  calcDefs(sourceId: string): CalcFieldDef[];
}

export interface AlertLinks {
  pageUrl: string;
  apiUrl: string;
  snoozeUrl: string;
  muteUrl: string;
}

export interface RulePatch {
  last_state?: AlertState;
  last_value?: number | null;
  last_checked_at?: string;
  last_triggered_at?: string | null;
  last_error?: string | null;
  group_state?: GroupState;
}

export interface AlertLog {
  kind: "alert";
  ref_id: string;
  dashboard_id: string | null;
  workspace_id?: string | null;
  recipient: string;
  status: "sent" | "failed" | "skipped";
  channel?: "email" | "telegram";
  error?: string;
  meta: Record<string, unknown>;
}

export interface AlertDeps {
  now(): Date;
  rulesForSource(sourceId: string): Promise<RuleRow[]>;
  staleRules(): Promise<RuleRow[]>;
  context(scope: ScopeRef): Promise<AlertCtx | null>;
  exec: Executor;
  /** Lúc dữ liệu của nguồn đổi lần cuối (ISO), null nếu chưa biết. */
  dataChangedAt(sourceId: string): Promise<string | null>;
  isOptedOut(email: string, ruleId: string): Promise<boolean>;
  send(m: MailMessage): Promise<SendResult>;
  /** Còn được gửi thêm email hôm nay không (hạn mức email theo gói). Bỏ trống = không giới hạn. */
  mailAllowed?(scope: ScopeRef): Promise<boolean>;
  /** Telegram (tuỳ chọn): cuộc trò chuyện đã nối cho một email; gửi chữ thuần; bỏ liên kết khi người dùng đã chặn bot. */
  telegramChat?(email: string): Promise<string | null>;
  sendChat?(chatId: string, text: string): Promise<TelegramSend>;
  forgetChat?(chatId: string): Promise<void>;
  log(e: AlertLog): Promise<void>;
  save(ruleId: string, patch: RulePatch): Promise<void>;
  creatorEmail(userId: string): Promise<string | null>;
  viewToken(dashboardId: string): Promise<string | null>;
  /** null = chưa cấu hình khoá link (KHÔNG được gửi: luôn phải có link huỷ nhận). */
  links(rule: RuleRow, email: string): AlertLinks | null;
  explain?(i: ExplainInput, ownerId: string): Promise<string | ExplainResult | null>;
  origin: string;
  appName?: string;
}

export interface RuleOutcome {
  ruleId: string;
  state: AlertState | "skipped";
  notify: Notify | "error";
  sent: number;
}

export interface EvalSummary {
  evaluated: number;
  notified: number;
  errors: number;
  outcomes: RuleOutcome[];
}

const MAX_RECIPIENTS = 20;
const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : null);

function parseGroupState(v: unknown): GroupState {
  const out = Object.create(null) as GroupState;
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, e] of Object.entries(v as Record<string, unknown>)) {
      const o = e as { since?: unknown; notifiedAt?: unknown } | null;
      if (o && typeof o.since === "string") out[k] = { since: o.since, notifiedAt: typeof o.notifiedAt === "string" ? o.notifiedAt : null };
    }
  }
  return out;
}

const dmyHm = (iso: string) => {
  const d = new Date(Date.parse(iso) + 7 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

// ---------------------------------------------------------------------------------------------
// Gửi thư cho người nhận
// ---------------------------------------------------------------------------------------------

type EmailParts = Omit<AlertEmailInput, "appName" | "kind" | "ruleName" | "dashboardName" | "dashboardUrl" | "snoozeUrl" | "muteUrl" | "unsubscribeUrl">;

/** Gửi thư tới các email trong `to` (bỏ người đã huỷ nhận). Trả số thư gửi thành công. */
async function deliver(
  rule: RuleRow, ctx: AlertCtx, kind: AlertEmailKind, parts: EmailParts, to: string[], deps: AlertDeps,
  image: InlineImage | null, meta: Record<string, unknown>,
): Promise<number> {
  let dashboardUrl: string;
  if (rule.dashboard_id) {
    const token = await deps.viewToken(rule.dashboard_id);
    dashboardUrl = token ? `${deps.origin}/view/${token}` : `${deps.origin}/d/${rule.dashboard_id}`;
  } else dashboardUrl = ctx.openUrl ?? `${deps.origin}/overview`;
  let sent = 0;
  const channels = rule.channels?.length ? rule.channels : ["email"];
  const wantEmail = channels.includes("email");
  const wantChat = channels.includes("telegram") && !!deps.telegramChat && !!deps.sendChat;
  for (const email of [...new Set(to.map((x) => x.toLowerCase()))].slice(0, MAX_RECIPIENTS)) {
    const base = { kind: "alert" as const, ref_id: rule.id, dashboard_id: rule.dashboard_id, ...(rule.dashboard_id ? {} : { workspace_id: rule.workspace_id ?? null }), recipient: email };
    try {
      if (await deps.isOptedOut(email, rule.id)) {
        await deps.log({ ...base, status: "skipped", meta: { ...meta, reason: "optout" } });
        continue;
      }
      const links = deps.links(rule, email);
      if (!links) {
        await deps.log({ ...base, status: "failed", error: "Chưa cấu hình UNSUBSCRIBE_SECRET", meta });
        continue;
      }
      const input: AlertEmailInput = {
        ...parts, appName: deps.appName ?? "Cerno", kind, ruleName: rule.name, dashboardName: ctx.dashboardName, dashboardUrl,
        snoozeUrl: links.snoozeUrl, muteUrl: links.muteUrl, unsubscribeUrl: links.pageUrl,
      };
      let okAny = false;

      if (wantEmail) {
        // Hạn mức email mỗi ngày của workspace (theo gói): hết thì không gửi email (và không tính là đã báo, lần sau thử lại).
        if (deps.mailAllowed && !(await deps.mailAllowed(scopeOf(rule)))) {
          await deps.log({ ...base, status: "skipped", meta: { ...meta, reason: "daily_limit" } });
        } else {
          const built = buildAlertEmail(input);
          // Luật theo cửa hàng (không có dashboard): đổi các cụm cố định nhắc tới "dashboard".
          const mail = rule.dashboard_id ? built : storeWording(built);
          const r = await deps.send({
            to: email, subject: mail.subject, html: mail.html, text: mail.text,
            ...(image ? { images: [image] } : {}),
            headers: { "List-Unsubscribe": `<${links.apiUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
          });
          await deps.log({ ...base, status: r.ok ? "sent" : "failed", ...(r.ok ? {} : { error: r.code === "not_configured" ? "Máy chủ chưa cấu hình gửi email." : "Không gửi được email." }), meta: { ...meta, ...(r.ok ? {} : { code: r.code }) } });
          if (r.ok) okAny = true;
        }
      }

      if (wantChat) {
        const chatId = await deps.telegramChat!(email);
        if (!chatId) {
          await deps.log({ ...base, channel: "telegram", status: "skipped", meta: { ...meta, reason: "telegram_not_linked" } });
        } else {
          const raw = buildAlertChatText(input);
          const text = rule.dashboard_id ? raw : scopeWording({ subject: "", html: "", text: raw }, STORE_NOUN).text;
          const r = await deps.sendChat!(chatId, text);
          await deps.log({ ...base, channel: "telegram", status: r.ok ? "sent" : "failed", ...(r.ok ? {} : { error: r.code === "blocked" ? "Người nhận đã chặn bot Telegram." : "Không gửi được tin Telegram." }), meta: { ...meta, ...(r.ok ? {} : { code: r.code }) } });
          if (r.ok) okAny = true;
          else if (r.code === "blocked") await deps.forgetChat?.(chatId).catch(() => {});
        }
      }
      if (okAny) sent++;
    } catch (e) {
      await deps.log({ ...base, status: "failed", error: (e instanceof Error ? e.message : "Lỗi").slice(0, 200), meta }).catch(() => {});
    }
  }
  return sent;
}

/** Các kỳ gần đây (14 kỳ) của luật một giá trị có khoảng thời gian: dùng cho ảnh mini chart và bảng trong thư. Lỗi thì null. */
async function seriesFor(draft: AlertDraft2, comp: AlertComputation, ctx: AlertCtx, deps: AlertDeps): Promise<AlertSeries | null> {
  if (comp.kind !== "single") return null;
  try {
    return await computeSeries(draft.metric, { exec: ctx.exec ?? deps.exec, calc: ctx.calcDefs(draft.metric.sourceId), now: deps.now() }, 14);
  } catch {
    return null;
  }
}

/** Ảnh mini chart 14 kỳ có vạch ngưỡng. Lỗi vẽ thì bỏ ảnh. */
function chartFor(draft: AlertDraft2, series: AlertSeries | null, ctx: AlertCtx): { image: InlineImage; alt: string } | null {
  if (!series) return null;
  try {
    const c = draft.condition;
    const threshold = c.type === "threshold" ? c.value : null;
    const title = `${metricLabel(draft.metric, ctx.calc.map((x) => x.name))} · ${series.labels.length} kỳ gần nhất`;
    const png = alertChartPng(series, threshold, title);
    if (!png) return null;
    return { image: { filename: "canh-bao.png", content: png.png, cid: "alert-chart@cerno.report", contentType: "image/png" }, alt: title };
  } catch {
    return null;
  }
}

type AlertDraft2 = { metric: AlertMetric; condition: AlertCondition };

// ---------------------------------------------------------------------------------------------
// Một luật
// ---------------------------------------------------------------------------------------------

/** Đánh dấu luật lỗi (cột đổi tên/xoá...) và báo người tạo MỘT lần (khi vừa chuyển sang lỗi). */
async function markError(rule: RuleRow, ctx: AlertCtx | null, message: string, deps: AlertDeps): Promise<RuleOutcome> {
  const first = rule.last_state !== "error";
  await deps.save(rule.id, { last_state: "error", last_error: message.slice(0, 300), last_checked_at: deps.now().toISOString() });
  let sent = 0;
  if (first && ctx) {
    sent = await notifyCreatorOfErrorCount(rule, ctx, message, deps);
  }
  return { ruleId: rule.id, state: "error", notify: first ? "error" : null, sent };
}

async function notifyCreatorOfErrorCount(rule: RuleRow, ctx: AlertCtx, message: string, deps: AlertDeps): Promise<number> {
  const email = await deps.creatorEmail(rule.created_by);
  if (!email) return 0;
  return deliver(rule, ctx, "error", { sentence: `Luật “${rule.name}” không chạy được`, summary: null, thresholdText: null, errorText: message, en: { sentence: `The rule “${rule.name}” could not run`, thresholdText: null } }, [email], deps, null, { notify: "error" });
}

/** Đánh giá và (nếu cần) gửi cảnh báo cho MỘT luật không phải `stale`. */
export async function processRule(rule: RuleRow, deps: AlertDeps, ctxCache: Map<string, Promise<AlertCtx | null>> = new Map()): Promise<RuleOutcome> {
  const now = deps.now();
  const nowIso = now.toISOString();
  const skip = (): RuleOutcome => ({ ruleId: rule.id, state: "skipped", notify: null, sent: 0 });
  if (!rule.enabled) return skip();

  const parsed = AlertDraft.safeParse({ metric: rule.metric, condition: rule.condition });
  let ctxP = ctxCache.get(scopeKey(rule));
  if (!ctxP) {
    ctxP = deps.context(scopeOf(rule));
    ctxCache.set(scopeKey(rule), ctxP);
  }
  const ctx = await ctxP;
  if (!parsed.success) return markError(rule, ctx, "Luật không còn hợp lệ, hãy mở và lưu lại luật này.", deps);
  if (!ctx) return skip(); // dashboard đã bị xoá: luật sẽ bị xoá theo (cascade)
  const draft = parsed.data;
  if (draft.condition.type === "stale") return skip();

  // Cột/nguồn của luật còn tồn tại không (có thể đã đổi tên hoặc xoá sau khi tạo luật)?
  const problems = checkRule(draft, ctx.sources, ctx.calc);
  if (problems.length) return markError(rule, ctx, problems[0], deps);

  let comp: AlertComputation;
  try {
    comp = await computeAlert(draft.metric, draft.condition, { exec: ctx.exec ?? deps.exec, calc: ctx.calcDefs(draft.metric.sourceId), now });
  } catch {
    // Lỗi tạm thời (DB, truy vấn): giữ nguyên trạng thái, ghi nhận để người dùng thấy.
    await deps.save(rule.id, { last_checked_at: nowIso, last_error: "Không tính được số liệu lần này, sẽ thử lại ở lần cập nhật dữ liệu sau." });
    return { ruleId: rule.id, state: rule.last_state, notify: null, sent: 0 };
  }

  const verdict = verdictOf(comp);
  if (verdict === "deferred") {
    await deps.save(rule.id, { last_checked_at: nowIso, last_error: null });
    return { ruleId: rule.id, state: rule.last_state, notify: null, sent: 0 };
  }

  // ---- Quyết định gửi ----
  const prev = { state: rule.last_state, lastTriggeredAt: rule.last_triggered_at ? new Date(rule.last_triggered_at) : null };
  const snooze = rule.snooze_until ? new Date(rule.snooze_until) : null;
  const base = nextAlertState(prev, verdict, now, rule.cooldown_minutes, rule.notify_recover, snooze);
  let notify: Notify = base.notify;
  let groupState: GroupState | undefined;
  let groupsToList: string[] = [];

  if (comp.kind === "groups") {
    const g = nextGroupState(parseGroupState(rule.group_state), comp.violating.map((v) => v.group), now, rule.cooldown_minutes, snooze, MAX_GROUPS_LISTED);
    groupState = g.state;
    groupsToList = g.notify;
    notify = g.notify.length > 0 ? (prev.state === "firing" ? "remind" : "fire") : base.notify === "recover" ? "recover" : null;
  }
  const triggered = notify === "fire" || notify === "remind";
  let lastTriggeredAt = triggered ? now : base.lastTriggeredAt;

  // ---- Gửi ----
  let sent = 0;
  let sendFailed = false;
  if (notify) {
    const summary = summarize(comp);
    const sentence = conditionSentence(draft.condition, draft.metric, comp.info.label, { calcNames: ctx.calc.map((c) => c.name), prevLabel: comp.info.prevLabel });
    // Phần tiếng Anh của các chữ động (email song ngữ).
    const win = draft.metric.window;
    const labelEn = spanLabel(win, comp.info.span, "en");
    const prevLabelEn = comp.info.prevSpan ? spanLabel(win, comp.info.prevSpan, "en") : undefined;
    const en: NonNullable<EmailParts["en"]> = {
      sentence: conditionSentence(draft.condition, draft.metric, labelEn, { calcNames: ctx.calc.map((c) => c.name), prevLabel: prevLabelEn, lang: "en" }),
      thresholdText: thresholdText(draft.condition, "en"),
      label: labelEn,
      ...(prevLabelEn ? { prevLabel: prevLabelEn } : {}),
    };
    const parts: EmailParts = { sentence, summary, thresholdText: thresholdText(draft.condition), en };
    if (comp.kind === "groups") {
      const items = comp.violating.filter((v) => groupsToList.includes(v.group)).map((v) => ({
        name: v.group,
        detail: v.evaluation.changePct != null ? `${v.evaluation.changePct > 0 ? "+" : "−"}${Math.abs(Math.round(v.evaluation.changePct * 10) / 10).toLocaleString("vi-VN")}%` : (v.evaluation.value ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 2 }),
      }));
      parts.groups = { groupBy: comp.groupBy, items, more: Math.max(0, comp.violating.length - items.length) };
    }
    const calcNames = ctx.calc.map((c) => c.name);
    const series = await seriesFor(draft, comp, ctx, deps);
    const cond = draft.condition;
    parts.detail = {
      metricName: metricLabel(draft.metric, calcNames),
      metricNameEn: metricLabel(draft.metric, calcNames, "en"),
      ...(ctx.sources.find((x) => x.id === draft.metric.sourceId)?.name ? { sourceName: ctx.sources.find((x) => x.id === draft.metric.sourceId)!.name } : {}),
      threshold: cond.type === "threshold" ? { op: cond.op, value: cond.value } : null,
      series,
      checkedAt: dmyHm(deps.now().toISOString()),
      cooldownMinutes: rule.cooldown_minutes,
    };
    let image: InlineImage | null = null;
    if (notify !== "recover") {
      const chart = chartFor(draft, series, ctx);
      if (chart) {
        image = chart.image;
        parts.chart = { cid: chart.image.cid, alt: chart.alt };
      }
    }
    if (notify === "fire" && deps.explain) {
      const ex = await deps.explain({ ruleName: rule.name, sentence, summary, condition: draft.condition }, ctx.ownerId).catch(() => null);
      if (typeof ex === "string") parts.explain = ex;
      else if (ex) {
        parts.explain = ex.vi;
        en.explain = ex.en;
      }
    }
    const kind: AlertEmailKind = notify === "recover" ? "recover" : notify === "remind" ? "remind" : "fire";
    sent = await deliver(rule, ctx, kind, parts, rule.recipients, deps, image, {
      notify, verdict, label: comp.info.label, ai: !!parts.explain, chart: !!image,
      ...(comp.kind === "groups" ? { groups: groupsToList.length } : {}),
    });
    // Không gửi được cho ai thì KHÔNG ghi là đã báo: lần cập nhật dữ liệu sau sẽ thử lại.
    if (triggered && sent === 0 && rule.recipients.length > 0) {
      sendFailed = true;
      lastTriggeredAt = prev.lastTriggeredAt;
      if (comp.kind === "groups") groupState = parseGroupState(rule.group_state);
    }
  }

  const value = comp.kind === "single" ? num(comp.evaluation.value) : comp.kind === "groups" ? comp.violating.length : null;
  await deps.save(rule.id, {
    last_state: base.state,
    last_value: value,
    last_checked_at: nowIso,
    last_triggered_at: lastTriggeredAt ? lastTriggeredAt.toISOString() : null,
    last_error: sendFailed ? "Không gửi được email cảnh báo, sẽ thử lại ở lần cập nhật dữ liệu sau." : null,
    ...(groupState ? { group_state: groupState } : {}),
  });
  return { ruleId: rule.id, state: base.state, notify, sent };
}

// ---------------------------------------------------------------------------------------------
// Luật "không có dữ liệu mới trong X giờ"
// ---------------------------------------------------------------------------------------------

async function processStale(rule: RuleRow, deps: AlertDeps, ctxCache: Map<string, Promise<AlertCtx | null>>): Promise<RuleOutcome> {
  if (!rule.enabled) return { ruleId: rule.id, state: "skipped", notify: null, sent: 0 };
  const now = deps.now();
  const nowIso = now.toISOString();
  const parsed = AlertDraft.safeParse({ metric: rule.metric, condition: rule.condition });
  let ctxP = ctxCache.get(scopeKey(rule));
  if (!ctxP) {
    ctxP = deps.context(scopeOf(rule));
    ctxCache.set(scopeKey(rule), ctxP);
  }
  const ctx = await ctxP;
  if (!parsed.success || parsed.data.condition.type !== "stale") return markError(rule, ctx, "Luật không còn hợp lệ, hãy mở và lưu lại luật này.", deps);
  if (!ctx) return { ruleId: rule.id, state: "skipped", notify: null, sent: 0 };
  const draft = parsed.data;
  const cond = draft.condition as Extract<AlertCondition, { type: "stale" }>;
  const problems = checkRule(draft, ctx.sources, ctx.calc);
  if (problems.length) return markError(rule, ctx, problems[0], deps);

  const changedAt = await deps.dataChangedAt(draft.metric.sourceId);
  const hoursAgo = changedAt ? (now.getTime() - Date.parse(changedAt)) / 3_600_000 : null;
  const verdict = hoursAgo === null ? "insufficient" : hoursAgo > cond.hours ? "firing" : "ok";

  const prev = { state: rule.last_state, lastTriggeredAt: rule.last_triggered_at ? new Date(rule.last_triggered_at) : null };
  const snooze = rule.snooze_until ? new Date(rule.snooze_until) : null;
  const res = nextAlertState(prev, verdict, now, rule.cooldown_minutes, rule.notify_recover, snooze);

  let sent = 0;
  let lastTriggeredAt = res.lastTriggeredAt;
  let failed = false;
  if (res.notify) {
    const kind: AlertEmailKind = res.notify === "recover" ? "recover" : res.notify === "remind" ? "remind" : "fire";
    sent = await deliver(
      rule, ctx, kind,
      { sentence: conditionSentence(cond, draft.metric, "", {}), summary: null, thresholdText: null, en: { sentence: conditionSentence(cond, draft.metric, "", { lang: "en" }), thresholdText: null }, stale: { hoursAgo: hoursAgo ?? 0, sinceText: changedAt ? dmyHm(changedAt) : null } },
      rule.recipients, deps, null, { notify: res.notify, verdict, hoursAgo: hoursAgo === null ? null : Math.round(hoursAgo * 10) / 10 },
    );
    if ((res.notify === "fire" || res.notify === "remind") && sent === 0 && rule.recipients.length > 0) {
      failed = true;
      lastTriggeredAt = prev.lastTriggeredAt;
    }
  }
  await deps.save(rule.id, {
    last_state: res.state,
    last_value: hoursAgo === null ? null : Math.round(hoursAgo * 10) / 10,
    last_checked_at: nowIso,
    last_triggered_at: lastTriggeredAt ? lastTriggeredAt.toISOString() : null,
    last_error: failed ? "Không gửi được email cảnh báo, sẽ thử lại ở lần kiểm tra sau." : null,
  });
  return { ruleId: rule.id, state: res.state, notify: res.notify, sent };
}

// ---------------------------------------------------------------------------------------------

async function runAll(rules: RuleRow[], fn: (r: RuleRow) => Promise<RuleOutcome>, errorsOut: { n: number }): Promise<RuleOutcome[]> {
  const out: RuleOutcome[] = [];
  for (const r of rules) {
    try {
      out.push(await fn(r));
    } catch (e) {
      errorsOut.n++;
      console.error("[alerts] luật lỗi:", r.id, e instanceof Error ? e.message : e);
    }
  }
  return out;
}

const summarizeRun = (outcomes: RuleOutcome[], errors: number): EvalSummary => ({
  evaluated: outcomes.filter((o) => o.state !== "skipped").length,
  notified: outcomes.reduce((n, o) => n + (o.sent > 0 ? 1 : 0), 0),
  errors: errors + outcomes.filter((o) => o.state === "error").length,
  outcomes,
});

/**
 * Chạy mọi luật (không phải stale) của một nguồn, SAU khi dữ liệu nguồn đã đổi. Không ném lỗi: lỗi cảnh báo không được làm hỏng đồng bộ.
 */
export async function evaluateAlertsForSource(sourceId: string, deps: AlertDeps): Promise<EvalSummary> {
  const err = { n: 0 };
  try {
    const rules = await deps.rulesForSource(sourceId);
    const cache = new Map<string, Promise<AlertCtx | null>>();
    const outcomes = await runAll(rules, (r) => processRule(r, deps, cache), err);
    return summarizeRun(outcomes, err.n);
  } catch (e) {
    console.error("[alerts] không chạy được luật của nguồn", sourceId, e instanceof Error ? e.message : e);
    return { evaluated: 0, notified: 0, errors: 1, outcomes: [] };
  }
}

/** Chạy mọi luật "không có dữ liệu mới" (gọi từ cron, không cần dữ liệu đổi). */
export async function evaluateStaleRules(deps: AlertDeps): Promise<EvalSummary> {
  const err = { n: 0 };
  try {
    const rules = await deps.staleRules();
    const cache = new Map<string, Promise<AlertCtx | null>>();
    const outcomes = await runAll(rules, (r) => processStale(r, deps, cache), err);
    return summarizeRun(outcomes, err.n);
  } catch (e) {
    console.error("[alerts] không chạy được luật stale", e instanceof Error ? e.message : e);
    return { evaluated: 0, notified: 0, errors: 1, outcomes: [] };
  }
}
