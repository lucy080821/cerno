import { z } from "@dashboard/schema";
import type { ScenarioBody } from "./actions-api";

/**
 * Kịch bản định giá đã lưu: đúng hình của hộp thoại "Thử thay đổi" (một sản phẩm, có thể đổi giá bán, giá vốn và quảng cáo).
 * Hàm thuần, dùng chung giữa API, hộp thoại và test.
 */
const pct = z.number().finite().min(-90).max(1000);

export const ScenarioSpec = z.object({
  key: z.string().trim().min(1).max(300),
  productName: z.string().max(300).default(""),
  deltaPct: pct.nullish(),
  unitCost: z.number().finite().min(0).max(1_000_000_000).nullish(),
  adsDeltaPct: z.number().finite().min(-100).max(1000).nullish(),
}).refine((s) => (s.deltaPct ?? 0) !== 0 || s.unitCost != null || (s.adsDeltaPct ?? 0) !== 0, { message: "Kịch bản chưa đổi gì" });

export const SaveScenarioInput = z.object({
  name: z.string().trim().min(1, "Đặt tên cho kịch bản").max(120),
  spec: ScenarioSpec,
});

export type ScenarioSpecT = z.infer<typeof ScenarioSpec>;

/** Chuyển kịch bản đã lưu thành nội dung gửi tới `POST /api/profit/simulate` (chỉ đọc). */
export function scenarioBody(spec: ScenarioSpecT): ScenarioBody {
  return {
    prices: spec.deltaPct != null && spec.deltaPct !== 0 ? [{ key: spec.key, deltaPct: spec.deltaPct }] : [],
    unitCosts: spec.unitCost != null ? [{ key: spec.key, unitCost: spec.unitCost }] : [],
    ads: spec.adsDeltaPct != null && spec.adsDeltaPct !== 0 ? [{ channel: "*", deltaPct: spec.adsDeltaPct }] : [],
  };
}
