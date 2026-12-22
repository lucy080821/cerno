import { NextResponse } from "next/server";
import { z } from "@dashboard/schema";
import { sameOrigin } from "@/lib/account-utils";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { computeProfitRange, findOrdersSource, membershipOf } from "@/lib/server/profit";
import { loadFeeConfig, makeFeeEstimator } from "@/lib/server/fees";
import { planForWorkspace } from "@/lib/server/plan";
import { featureViolation } from "@/lib/plan";
import { parseRangeParams } from "@/lib/profit/period";
import { productKey, type OrderProfit } from "@/lib/profit/order-profit";
import { MAX_TARGET_MARGIN, MIN_TARGET_MARGIN, priceForMargin, runScenario, type TargetPriceResult } from "@/lib/profit/simulate";
import { readText } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(60, 60_000);
const Key = z.string().trim().min(1).max(200);
const Day = z.string().max(10).nullish();
const Body = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("scenario"),
    from: Day, to: Day,
    prices: z.array(z.object({ key: Key, deltaPct: z.number().finite().min(-90).max(1000) })).max(20).default([]),
    unitCosts: z.array(z.object({ key: Key, unitCost: z.number().finite().min(0).max(1_000_000_000) })).max(20).default([]),
    ads: z.array(z.object({ channel: z.string().trim().min(1).max(40), deltaPct: z.number().finite().min(-100).max(1000) })).max(10).default([]),
  }),
  z.object({ mode: z.literal("target"), from: Day, to: Day, margin: z.number().finite().min(MIN_TARGET_MARGIN).max(MAX_TARGET_MARGIN) }),
]);

/** Số sản phẩm tối đa tính giá mục tiêu mỗi lượt (xếp theo doanh thu) và thời gian tối đa. */
const MAX_TARGET_PRODUCTS = 300;
const TARGET_BUDGET_MS = 15_000;

/**
 * Mô phỏng "nếu… thì…" (chỉ ĐỌC, không ghi gì). `scenario`: đổi giá / giá vốn / quảng cáo rồi so lãi trước và sau.
 * `target`: với mỗi sản phẩm đã đủ giá vốn, giá bán trung bình để đạt biên lãi mục tiêu. Số liệu tính bằng đúng các hàm của các trang lãi.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Quá nhiều yêu cầu, thử lại sau ít giây." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });

  const text = await readText(req, 50_000);
  if (text === null) return NextResponse.json({ error: "Yêu cầu quá lớn" }, { status: 413 });
  let parsed;
  try {
    parsed = Body.safeParse(JSON.parse(text));
  } catch {
    return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: "Thông số mô phỏng không hợp lệ" }, { status: 400 });
  const body = parsed.data;
  // "Giá bán để đạt biên lãi" là tính năng Trả phí; chặn ở server, không chỉ ẩn trên giao diện.
  if (body.mode === "target") {
    const violation = featureViolation(await planForWorkspace(member.workspaceId), "smartPricing");
    if (violation) return NextResponse.json({ error: violation.message, code: violation.code }, { status: 403 });
  }

  const [source, fees] = await Promise.all([findOrdersSource(supabase, member.workspaceId), loadFeeConfig(supabase, member.workspaceId)]);
  if (!source) return NextResponse.json({ error: "Chưa có dữ liệu đơn hàng" }, { status: 404 });
  try {
    const { orders, summary } = await computeProfitRange(source.id, fees, parseRangeParams(body.from ?? null, body.to ?? null));
    const estimate = makeFeeEstimator(fees);
    if (body.mode === "scenario") {
      return NextResponse.json({ mode: "scenario", ...runScenario(orders, { prices: body.prices, unitCosts: body.unitCosts, ads: body.ads }, estimate, summary) }, { headers: { "cache-control": "private, no-store" } });
    }
    // Chỉ mục sản phẩm → các đơn có sản phẩm đó (một lần), để mỗi sản phẩm chỉ tính trên đơn của nó.
    const byKey = new Map<string, OrderProfit[]>();
    for (const o of orders) {
      if (!o.valid) continue;
      for (const k of new Set(o.lines.map((l) => productKey(l.sku, l.product)))) if (k !== null) (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(o);
    }
    const started = Date.now();
    const targets: Record<string, TargetPriceResult> = {};
    let skipped = 0;
    for (const p of summary.products.filter((x) => x.profit !== null && x.orders > 0).slice(0, MAX_TARGET_PRODUCTS)) {
      if (Date.now() - started > TARGET_BUDGET_MS) {
        skipped++;
        continue;
      }
      targets[p.key] = priceForMargin(byKey.get(p.key) ?? [], p.key, body.margin, estimate);
    }
    return NextResponse.json({ mode: "target", margin: body.margin, targets, skipped }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("[api/profit/simulate]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không mô phỏng được, thử lại sau." }, { status: 502 });
  }
}
