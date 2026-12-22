import { NextResponse } from "next/server";
import { ReportSubscriptionInput } from "@dashboard/schema";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/server/session-user";
import { requestOrigin } from "@/lib/auth/public-origin";
import { limitsOf, reportViolation } from "@/lib/plan";
import { planForWorkspace, telegramOthersInWorkspace } from "@/lib/server/plan";
import { mailConfigured, sendMail } from "@/lib/server/mail";
import { unsubscribeConfigured } from "@/lib/server/notify/unsubscribe";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { requestVertical } from "@/lib/server/request-vertical";
import { createComposeCaches } from "@/lib/server/reports/compose";
import { composeWorkspaceReport, liveVerticalDeps } from "@/lib/server/reports/live";
import { inlineCidImages, scheduleFor, subscriptionColumns, testSubject } from "@/lib/server/reports/api-helpers";
import { findOrdersSourceId } from "@/lib/server/workspace-notify/context";
import { buildVerticalDoc } from "@/lib/server/workspace-notify/vertical-doc";
import { isReportVertical, NO_VERTICAL_DATA, type ReportVertical } from "@/lib/server/workspace-notify/vertical-compose";
import { telegramOnlyBlock } from "@/lib/server/telegram/guard";
import { LARGE_BODY, readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const UUID_RE = /^[0-9a-f-]{36}$/i;
const previewLimited = createRateLimiter(6, 60_000);
const testLimited = createRateLimiter(3, 10 * 60_000);

const fail = (error: string, status: number, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status });

/** Cột chưa có: chưa chạy migration 0025. */
const needsMigration = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || e.code === "PGRST200" || /workspace_id/.test(e.message ?? ""));
const MIGRATION_MSG = "Cần chạy migration 0025_workspace_notify.sql trên Supabase trước khi dùng báo cáo theo cửa hàng.";
const CHANNELS_MIGRATION_MSG = "Cần chạy migration 0031_notify_channels.sql trên Supabase trước khi gửi báo cáo qua Telegram.";
const VERTICAL_MIGRATION_MSG = "Cần chạy migration 0028_report_vertical.sql trên Supabase trước khi đặt báo cáo định kỳ ở subdomain này.";
const TYPE_MIGRATION_MSG = "Cần chạy migration 0016 (loại báo cáo) trên cơ sở dữ liệu trước khi dùng báo cáo tổng quan.";

/** Cơ sở dữ liệu đã có cột (migration 0016 / 0028) chưa. Chỉ nhớ kết quả "có". */
const known = new Set<string>();
async function hasColumn(col: "report_type" | "vertical" | "channels"): Promise<boolean> {
  if (known.has(col)) return true;
  const { error } = await createAdminClient().from("report_subscriptions").select(col).limit(1);
  if (!error) known.add(col);
  return !error;
}

/** Đăng ký có thuộc subdomain đang xem không (null/ecom = bán hàng). */
const inVertical = (row: { vertical?: string | null }, v: ReportVertical | null) => (isReportVertical(row.vertical) ? row.vertical : null) === v;

/**
 * Báo cáo định kỳ theo WORKSPACE (không gắn dashboard). Nội dung theo subdomain: bán hàng (ecom, host gốc) = số liệu các trang lãi;
 * ad/social/digital = dựng từ mẫu của subdomain trên các nguồn khớp cột (`buildVerticalDoc`).
 * Quyền: thành viên owner/editor quản lý mọi người nhận; viewer chỉ đăng ký cho CHÍNH email của mình (RLS của migration 0025 + kiểm ở đây).
 */
async function context(req: Request) {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return { error: auth.response } as const;
  const m = await membershipOf(supabase, auth.user.id);
  if (!m) return { error: fail("Bạn chưa thuộc cửa hàng nào", 403) } as const;
  const v = requestVertical(req);
  return {
    supabase,
    workspaceId: m.workspaceId,
    user: auth.user,
    email: (auth.user.email ?? "").toLowerCase(),
    isOwner: m.editable,
    vertical: isReportVertical(v) ? v : null,
  } as const;
}

/** Thông báo khi subdomain chưa có dữ liệu để làm báo cáo (null = có). */
async function missingData(workspaceId: string, vertical: ReportVertical | null, origin: string): Promise<string | null> {
  if (!vertical) return (await findOrdersSourceId(workspaceId)) ? null : "Cửa hàng chưa có dữ liệu đơn hàng để làm báo cáo.";
  const ws = await liveVerticalDeps(origin).loadWorkspace(workspaceId);
  return ws && buildVerticalDoc(vertical, ws.sources) ? null : NO_VERTICAL_DATA[vertical];
}

export async function GET(req: Request) {
  const c = await context(req);
  if ("error" in c) return c.error;
  const plan = await planForWorkspace(c.workspaceId);
  const lim = limitsOf(plan);
  const common = {
    isOwner: c.isOwner,
    me: c.email,
    viewLinkEnabled: false,
    mailReady: mailConfigured() && unsubscribeConfigured(),
    limit: lim.reportSubscriptions,
    plan,
    planLabel: lim.label,
    limits: { frequencies: lim.reportFrequencies, aiReports: lim.aiReports, channels: lim.channels },
    vertical: c.vertical,
  };
  const { data, error } = await c.supabase.from("report_subscriptions").select("*").eq("workspace_id", c.workspaceId).is("dashboard_id", null).order("created_at");
  if (error) {
    if (needsMigration(error)) return NextResponse.json({ subscriptions: [], migrationNeeded: true, ...common });
    return fail("Không đọc được danh sách báo cáo", 500);
  }
  const vertMissing = !!c.vertical && !(await hasColumn("vertical"));
  return NextResponse.json(
    {
      subscriptions: (data ?? []).filter((r) => inVertical(r as { vertical?: string | null }, c.vertical)),
      ...common,
      ...(vertMissing ? { verticalMigrationNeeded: true } : {}),
      noData: await missingData(c.workspaceId, c.vertical, requestOrigin(req)),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

/** Cột ghi khi tạo/sửa: báo cáo theo workspace không có widget để chọn ảnh và không có link xem. */
function columnsFor(input: ReportSubscriptionInput, typed: boolean, vertical: ReportVertical | null, withVertical: boolean, withChannels: boolean) {
  return {
    ...subscriptionColumns({ ...input, widget_ids: [], link_mode: "login" }, typed, withChannels),
    ...(withVertical ? { vertical } : {}),
  };
}

/** POST: tạo đăng ký. `?preview=1` xem trước (không lưu, không gửi). `?test=1` gửi thử cho chính mình. */
export async function POST(req: Request) {
  const c = await context(req);
  if ("error" in c) return c.error;
  const url = new URL(req.url);
  const parsed = ReportSubscriptionInput.safeParse(await readJson(req, LARGE_BODY));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Thông tin không hợp lệ", 400);
  const input = { ...parsed.data, widget_ids: [], link_mode: "login" as const };
  if (!c.isOwner && input.recipient_email !== c.email) return fail("Bạn chỉ đăng ký nhận báo cáo cho chính email của mình.", 403);

  const origin = requestOrigin(req);
  const wantPreview = url.searchParams.get("preview") === "1";
  const wantTest = url.searchParams.get("test") === "1";
  if (wantPreview || wantTest) {
    if (wantTest && !c.email) return fail("Tài khoản của bạn chưa có email để gửi thử.", 400);
    if (wantTest ? testLimited(c.user.id) : previewLimited(c.user.id)) return fail("Bạn thao tác quá nhanh, thử lại sau ít phút.", 429);
    if (wantTest && !mailConfigured()) return fail("Máy chủ chưa cấu hình gửi email.", 503);
    let r;
    try {
      r = await composeWorkspaceReport(origin, c.workspaceId, { ...input, vertical: c.vertical }, {
        now: new Date(),
        caches: createComposeCaches(),
        unsubscribeUrl: `${origin}/reports`,
      });
    } catch (e) {
      console.error("[api/workspace/reports]", e instanceof Error ? e.message : e);
      return fail("Không soạn được báo cáo.", 500);
    }
    if (!r.ok) return fail(r.error, 409);
    if (wantPreview) return NextResponse.json({ subject: r.email.subject, html: inlineCidImages(r.email.html, r.images), text: r.email.text, meta: r.meta });
    const sent = await sendMail({ to: c.email, subject: testSubject(r.email.subject), html: r.email.html, text: r.email.text, images: r.images });
    if (!sent.ok) return fail("Không gửi được email thử, thử lại sau.", 502);
    return NextResponse.json({ sent: true, to: c.email, meta: r.meta });
  }

  const typed = await hasColumn("report_type");
  if (!typed && input.report_type === "overview") return fail(TYPE_MIGRATION_MSG, 409);
  const withVertical = await hasColumn("vertical");
  if (c.vertical && !withVertical) return fail(VERTICAL_MIGRATION_MSG, 409);
  const withChannels = await hasColumn("channels");
  if (!withChannels && input.channels.includes("telegram")) return fail(CHANNELS_MIGRATION_MSG, 409);
  const admin = createAdminClient();
  const plan = await planForWorkspace(c.workspaceId);
  const { count } = await admin.from("report_subscriptions").select("id", { count: "exact", head: true }).eq("workspace_id", c.workspaceId).is("dashboard_id", null);
  const tgOthers = input.channels.includes("telegram") ? await telegramOthersInWorkspace(c.workspaceId, "report_subscriptions") : 0;
  const v = reportViolation(plan, input, count ?? 0, true, tgOthers);
  if (v) return fail(v.message, 403, { code: v.code });
  { const tb = await telegramOnlyBlock(input.channels, [input.recipient_email]); if (tb) return fail(tb, 400); }
  const { data, error } = await c.supabase
    .from("report_subscriptions")
    .insert({ workspace_id: c.workspaceId, dashboard_id: null, created_by: c.user.id, ...columnsFor(input, typed, c.vertical, withVertical, withChannels) })
    .select("*")
    .single();
  if (error || !data) return needsMigration(error) ? fail(MIGRATION_MSG, 409) : fail("Không tạo được đăng ký báo cáo", 500);
  // Lịch chạy chỉ service role được ghi (column grant): đặt ngay sau khi RLS đã cho phép tạo.
  const { data: scheduled } = await admin.from("report_subscriptions").update(scheduleFor(input, new Date())).eq("id", (data as { id: string }).id).select("*").single();
  return NextResponse.json({ subscription: scheduled ?? data }, { status: 201 });
}

/** PATCH ?id=<đăng ký>: sửa (gửi đủ các trường cấu hình, giống lúc tạo). Đăng ký giữ nguyên subdomain đã đặt nó. */
export async function PATCH(req: Request) {
  const c = await context(req);
  if ("error" in c) return c.error;
  const subId = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID_RE.test(subId)) return fail("ID đăng ký không hợp lệ", 400);
  const parsed = ReportSubscriptionInput.safeParse(await readJson(req, LARGE_BODY));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Thông tin không hợp lệ", 400);
  const input = { ...parsed.data, widget_ids: [], link_mode: "login" as const };
  if (!c.isOwner && input.recipient_email !== c.email) return fail("Bạn chỉ đăng ký nhận báo cáo cho chính email của mình.", 403);
  const tgOthers = input.channels.includes("telegram") ? await telegramOthersInWorkspace(c.workspaceId, "report_subscriptions", subId) : 0;
  const v = reportViolation(await planForWorkspace(c.workspaceId), input, 0, false, tgOthers);
  if (v) return fail(v.message, 403, { code: v.code });
  { const tb = await telegramOnlyBlock(input.channels, [input.recipient_email]); if (tb) return fail(tb, 400); }
  const typed = await hasColumn("report_type");
  if (!typed && input.report_type === "overview") return fail(TYPE_MIGRATION_MSG, 409);
  const withChannels = await hasColumn("channels");
  if (!withChannels && input.channels.includes("telegram")) return fail(CHANNELS_MIGRATION_MSG, 409);

  const { data, error } = await c.supabase
    .from("report_subscriptions")
    .update(columnsFor(input, typed, null, false, withChannels))
    .eq("id", subId)
    .eq("workspace_id", c.workspaceId)
    .is("dashboard_id", null)
    .select("*")
    .maybeSingle();
  if (error) return fail("Không lưu được thay đổi", 500);
  if (!data) return fail("Không tìm thấy đăng ký (hoặc bạn không có quyền sửa)", 404);
  const { data: scheduled } = await createAdminClient().from("report_subscriptions").update(scheduleFor(input, new Date())).eq("id", subId).select("*").single();
  return NextResponse.json({ subscription: scheduled ?? data });
}

/** DELETE ?id=<đăng ký>. */
export async function DELETE(req: Request) {
  const c = await context(req);
  if ("error" in c) return c.error;
  const subId = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID_RE.test(subId)) return fail("ID đăng ký không hợp lệ", 400);
  const { data, error } = await c.supabase.from("report_subscriptions").delete().eq("id", subId).eq("workspace_id", c.workspaceId).is("dashboard_id", null).select("id");
  if (error) return fail("Không xoá được đăng ký", 500);
  if (!data?.length) return fail("Không tìm thấy đăng ký (hoặc bạn không có quyền xoá)", 404);
  return NextResponse.json({ ok: true });
}
