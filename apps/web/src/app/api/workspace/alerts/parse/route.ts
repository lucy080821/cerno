import { NextResponse } from "next/server";
import { z } from "@dashboard/schema";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/server/session-user";
import { collectChat } from "@/lib/server/ai/collect";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { computeAlert, summarize } from "@/lib/server/alerts/compute";
import { ASK_TOOL, MAX_REQUEST_CHARS, PARSE_SYSTEM, PARSE_SYSTEM_STORE, PROPOSE_TOOL, buildParseMessage, interpretParse, type SourceForParse } from "@/lib/server/alerts/parse-ai";
import { liveChat } from "@/lib/server/reports/live";
import { aiParseViolation } from "@/lib/plan";
import { planForWorkspace, releaseAiParse, reserveAiParse } from "@/lib/server/plan";
import { membershipOf } from "@/lib/server/profit";
import { NOTIFY_CALC } from "@/lib/profit/notify-metrics";
import { loadWorkspaceAlertCtx, scopedSchema } from "@/lib/server/workspace-notify/context";
import { requestVertical } from "@/lib/server/request-vertical";
import { getSourceMeta, getSourceRows } from "@/lib/server/row-cache";
import type { Row } from "@dashboard/chart-engine";
import { enrichedOrderRows } from "@/lib/server/workspace-notify/exec";
import { LARGE_BODY, readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(5, 60_000);
const Body = z.object({ text: z.string().trim().min(3).max(MAX_REQUEST_CHARS) });
const fail = (error: string, status: number, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status });

/** "Tạo bằng AI" cho cảnh báo theo cửa hàng: giống bản theo dashboard nhưng đọc cột của bảng đơn hàng đa kênh (kèm cột Lãi). */
export async function POST(req: Request) {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  const m = await membershipOf(supabase, auth.user.id);
  if (!m) return fail("Bạn chưa thuộc cửa hàng nào", 403);
  if (limited(auth.user.id)) return fail("Bạn thao tác quá nhanh, thử lại sau một phút.", 429);

  const body = Body.safeParse(await readJson(req, LARGE_BODY));
  if (!body.success) return fail("Hãy mô tả điều bạn muốn được báo (3–500 ký tự).", 400);

  const ac = await loadWorkspaceAlertCtx(m.workspaceId);
  const sc = scopedSchema(ac, requestVertical(req));
  if (!ac || !sc.sources.length) return fail("Chưa có nguồn dữ liệu để đặt cảnh báo.", 409);
  const isOrders = sc.sources.length === 1 && sc.sources[0].id === ac.ordersSourceId;

  // Vài giá trị mẫu mỗi cột. Bảng đơn hàng không có dữ liệu người mua; nguồn khác chỉ lấy 3 giá trị khác rỗng mỗi cột.
  const forAi: SourceForParse[] = [];
  for (const src of sc.sources.slice(0, 5)) {
    let rows: Row[] = [];
    try {
      if (src.id === ac.ordersSourceId) rows = (await enrichedOrderRows(m.workspaceId, src.id)).slice(0, 300);
      else {
        const meta = await getSourceMeta(src.id);
        if (meta) rows = (await getSourceRows(src.id, meta)).slice(0, 300);
      }
    } catch {
      /* không đọc được mẫu: vẫn gửi tên + kiểu cột */
    }
    forAi.push({
      id: src.id,
      name: src.name,
      columns: src.columns.map((col) => ({
        name: col.name,
        type: col.type,
        samples: rows.map((r) => r[col.name]).filter((v) => v !== null && v !== undefined && v !== "").slice(0, 3).map((v) => String(v)),
      })),
    });
  }

  const plan = await planForWorkspace(m.workspaceId);
  if (!(await reserveAiParse(auth.user.id, plan))) {
    const v = aiParseViolation(plan);
    return fail(v.message, 403, { code: v.code });
  }

  const outcome = await liveChat(ac.ownerId)({
    system: isOrders ? PARSE_SYSTEM_STORE : PARSE_SYSTEM,
    messages: [{ role: "user", content: buildParseMessage(body.data.text, forAi, isOrders ? NOTIFY_CALC.map((c) => ({ name: c.name, sourceId: ac.ordersSourceId!, expression: c.expression })) : []) }],
    tools: [PROPOSE_TOOL, ASK_TOOL],
  });
  if (!outcome.ok) {
    await releaseAiParse(auth.user.id, plan);
    return NextResponse.json({ ai: false, error: typeof outcome.body.error === "string" ? outcome.body.error : "AI không phản hồi." });
  }
  let result;
  try {
    result = interpretParse(await collectChat(outcome.stream), sc.sources, sc.calc);
  } catch {
    return NextResponse.json({ ai: false, error: "Kết nối AI bị gián đoạn." });
  }

  if (result.kind === "question") return NextResponse.json({ ai: true, question: result.question });
  if (result.kind === "invalid") return NextResponse.json({ ai: true, invalid: true, errors: result.errors });

  let summary = null;
  if (result.draft.condition.type !== "stale") {
    try {
      summary = summarize(await computeAlert(result.draft.metric, result.draft.condition, { exec: ac.exec!, calc: ac.calcDefs(result.draft.metric.sourceId), now: new Date() }));
    } catch {
      /* không tính được giá trị hiện tại: vẫn hiện bản nháp */
    }
  }
  return NextResponse.json({ ai: true, draft: { name: result.name, metric: result.draft.metric, condition: result.draft.condition, source_prompt: body.data.text }, summary });
}
