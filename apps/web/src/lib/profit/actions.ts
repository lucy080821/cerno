import { z } from "@dashboard/schema";
import type { ProfitSummary } from "./order-profit";
import { addDays, type DateRange } from "./period";
import type { TodoKind } from "./todos";

/**
 * Việc đã làm và thay đổi đang theo dõi (bảng `todo_actions`): chụp số liệu TRƯỚC khi làm, sau N ngày đo lại bằng đúng công thức
 * lãi của các trang lãi rồi so sánh. Hàm thuần, có test; phần đọc/ghi DB ở `lib/server/profit-actions.ts`.
 *
 * Chỉ là so sánh trước/sau: nhiều thứ đổi cùng lúc (mùa vụ, khuyến mãi, giá sàn) nên KHÔNG khẳng định thay đổi gây ra kết quả.
 */

export type ActionKind = TodoKind | "whatif_price" | "whatif_cost" | "whatif_ads" | "vertical_todo";

export const ACTION_KINDS = ["missing_cost", "loss_product", "ads_product", "returns", "thin", "whatif_price", "whatif_cost", "whatif_ads", "vertical_todo"] as const satisfies readonly ActionKind[];
export const MEASURE_DAYS = [7, 14, 30] as const;
export type MeasureDays = (typeof MEASURE_DAYS)[number];
export const DEFAULT_MEASURE_DAYS: MeasureDays = 14;
/** Mỗi khoảng trước/sau cần ít nhất ngần này đơn mới kết luận (ít hơn là "chưa đủ dữ liệu"). */
export const MIN_ORDERS_TO_JUDGE = 3;
/** Quá hạn này sau ngày cuối khoảng đo mà dữ liệu vẫn chưa tới thì đo luôn (ra "chưa đủ dữ liệu") thay vì chờ mãi. */
export const MAX_WAIT_DAYS = 14;

/** Việc nhập giá vốn là việc về dữ liệu, không có chỉ số để đo trước/sau. */
export const isMeasurable = (kind: ActionKind): boolean => kind !== "missing_cost" && kind !== "vertical_todo";

/** Phạm vi số liệu của một loại việc: một sản phẩm hay cả cửa hàng. */
export const scopeOf = (kind: ActionKind, subjectKey: string | null): "product" | "store" =>
  subjectKey && (kind === "loss_product" || kind === "ads_product" || kind === "whatif_price" || kind === "whatif_cost") ? "product" : "store";

export interface Snapshot {
  from: string;
  to: string;
  scope: "product" | "store";
  /** Số đơn hợp lệ trong khoảng (sản phẩm: số đơn có sản phẩm; cửa hàng: số đơn đã tính được lãi). */
  orders: number;
  profitPerOrder: number | null;
  margin: number | null;
  avgPrice: number | null;
  adPerOrder: number | null;
  /** Tỷ lệ đơn hoàn + hủy trên mọi đơn (chỉ phạm vi cửa hàng). */
  returnCancelRate: number | null;
  /** Tỷ lệ đơn lãi mỏng trên đơn đã tính được lãi (chỉ phạm vi cửa hàng). */
  thinRate: number | null;
}

/** Chụp số liệu của một sản phẩm (theo `key`) hoặc cả cửa hàng từ tổng hợp lãi của MỘT khoảng ngày. */
export function snapshotOf(summary: ProfitSummary, scope: "product" | "store", key: string | null, span: DateRange): Snapshot {
  const base = { from: span.from, to: span.to, scope };
  if (scope === "product") {
    const p = summary.products.find((x) => x.key === key);
    return {
      ...base, orders: p?.orders ?? 0, profitPerOrder: p?.profitPerOrder ?? null,
      margin: p && p.profit !== null && p.revenue > 0 ? p.profit / p.revenue : null,
      avgPrice: p?.avgPrice ?? null, adPerOrder: p && p.orders > 0 ? p.adCost / p.orders : null, returnCancelRate: null, thinRate: null,
    };
  }
  return {
    ...base, orders: summary.computable, profitPerOrder: summary.avgProfit, margin: summary.margin, avgPrice: null,
    adPerOrder: summary.computable > 0 ? summary.adCost / summary.computable : null,
    returnCancelRate: summary.orders > 0 ? (summary.returned + summary.cancelled) / summary.orders : null,
    thinRate: summary.computable > 0 ? summary.thin / summary.computable : null,
  };
}

export type PrimaryMetric = "profitPerOrder" | "returnCancelRate" | "thinRate";

/** Chỉ số chính để phán xét tốt/xấu của từng loại việc, và chiều "tốt hơn". */
export function primaryOf(kind: ActionKind): { metric: PrimaryMetric; better: "higher" | "lower"; unit: "vnd" | "rate" } {
  if (kind === "returns") return { metric: "returnCancelRate", better: "lower", unit: "rate" };
  if (kind === "thin") return { metric: "thinRate", better: "lower", unit: "rate" };
  return { metric: "profitPerOrder", better: "higher", unit: "vnd" };
}

/** Khoảng trước (N ngày ngay trước ngày làm) và sau (N ngày ngay sau), ngày làm không thuộc khoảng nào vì thay đổi có thể diễn ra giữa ngày. */
export function measureWindows(doneOn: string, days: number): { before: DateRange; after: DateRange; measureAfter: string } {
  return { before: { from: addDays(doneOn, -days), to: addDays(doneOn, -1) }, after: { from: addDays(doneOn, 1), to: addDays(doneOn, days) }, measureAfter: addDays(doneOn, days + 1) };
}

/** Đến lúc đo chưa: đã qua ngày cuối của khoảng sau, và dữ liệu đã phủ tới đó (hoặc đã chờ quá lâu). */
export function dueState(after: DateRange, today: string, dataMax: string | null): "wait_date" | "wait_data" | "ready" {
  if (today <= after.to) return "wait_date";
  if (dataMax !== null && dataMax >= after.to) return "ready";
  return today > addDays(after.to, MAX_WAIT_DAYS) ? "ready" : "wait_data";
}

export type Verdict = "better" | "worse" | "same" | "insufficient";

export interface Judgement {
  verdict: Verdict;
  metric: PrimaryMetric;
  before: number | null;
  after: number | null;
  /** after − before (null khi chưa đủ dữ liệu). */
  diff: number | null;
}

/** Dung sai coi là "không đổi": tiền = max(1.000đ, 5% mức trước); tỷ lệ = 2 điểm %. */
const tolerance = (unit: "vnd" | "rate", before: number): number => (unit === "rate" ? 0.02 : Math.max(1000, Math.abs(before) * 0.05));

export function judge(kind: ActionKind, before: Snapshot, after: Snapshot): Judgement {
  const { metric, better, unit } = primaryOf(kind);
  const b = before[metric];
  const a = after[metric];
  const base = { metric, before: b, after: a };
  if (b === null || a === null || before.orders < MIN_ORDERS_TO_JUDGE || after.orders < MIN_ORDERS_TO_JUDGE) return { ...base, verdict: "insufficient", diff: null };
  const diff = a - b;
  if (Math.abs(diff) <= tolerance(unit, b)) return { ...base, verdict: "same", diff };
  const improved = better === "higher" ? diff > 0 : diff < 0;
  return { ...base, verdict: improved ? "better" : "worse", diff };
}

/** Kết quả đo được lưu ở `todo_actions.result`. */
export interface ActionResult {
  after: Snapshot;
  judgement: Judgement;
}

// ---------------------------------------------------------------------------------------------------------------------
// Đầu vào của API

const Num = z.number().finite();
export const ActionPlan = z.object({
  deltaPct: Num.min(-90).max(1000).optional(),
  unitCost: Num.min(0).max(1_000_000_000).optional(),
  adsDeltaPct: Num.min(-100).max(1000).optional(),
});
export type ActionPlan = z.infer<typeof ActionPlan>;

export const ActionInput = z
  .object({
    source: z.enum(["todo", "whatif"]),
    todoKey: z.string().trim().min(1).max(300).optional(),
    kind: z.enum(ACTION_KINDS),
    subjectKey: z.string().trim().min(1).max(300).optional(),
    subjectName: z.string().trim().max(200).optional(),
    note: z.string().trim().max(300).optional(),
    days: z.union([z.literal(7), z.literal(14), z.literal(30)]).optional(),
    plan: ActionPlan.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.source === "todo" && !v.todoKey) ctx.addIssue({ code: "custom", message: "todoKey_required" });
    if (v.source === "whatif" && !v.kind.startsWith("whatif_")) ctx.addIssue({ code: "custom", message: "kind_mismatch" });
    if (v.source === "todo" && v.kind.startsWith("whatif_")) ctx.addIssue({ code: "custom", message: "kind_mismatch" });
    // Việc cần làm của subdomain (ad, social, digital) có mã dạng "<vertical>:<loại>:<đối tượng>" và không có số liệu lãi để chụp/đo.
    if (v.kind === "vertical_todo" && !/^(ad|social|digital):[a-z0-9_]+:/.test(v.todoKey ?? "")) ctx.addIssue({ code: "custom", message: "todoKey_invalid" });
    if (v.source === "whatif" && !v.plan) ctx.addIssue({ code: "custom", message: "plan_required" });
  });
export type ActionInput = z.infer<typeof ActionInput>;

/** Dòng `todo_actions` gửi cho trình duyệt. */
export interface ActionRow {
  id: string;
  source: "todo" | "whatif";
  todoKey: string | null;
  kind: ActionKind;
  subjectKey: string | null;
  subjectName: string;
  note: string;
  plan: ActionPlan;
  expected: { profitPerOrder: number | null } | null;
  baseline: Snapshot;
  measureDays: MeasureDays | null;
  doneOn: string;
  measureAfter: string | null;
  result: ActionResult | null;
  createdAt: string;
}

/** Trạng thái hiển thị của một việc đã làm. */
export type ActionState = "done" | "waiting" | "better" | "worse" | "same" | "insufficient";

export function actionState(a: Pick<ActionRow, "measureDays" | "result">): ActionState {
  if (a.measureDays === null) return "done";
  if (!a.result) return "waiting";
  return a.result.judgement.verdict;
}

/** Mức tăng giá (%) gợi ý để sản phẩm lỗ về hòa vốn rồi dư một chút: tới giá hòa vốn + 5 điểm %, tối thiểu 5%, tối đa 100%. */
export function suggestedPriceRise(avgPrice: number | null | undefined, breakEven: number | null | undefined): number {
  if (!avgPrice || !breakEven || avgPrice <= 0) return 10;
  // Làm tròn trước khi lấy trần để sai số số thực (1,1 − 1 = 0,1000000000000001) không cộng thêm 1 điểm %.
  const rise = Math.round((breakEven / avgPrice - 1) * 1e6) / 1e4;
  return Math.min(100, Math.max(5, Math.ceil(rise) + 5));
}

