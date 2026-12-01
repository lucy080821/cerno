import { mean } from "./stats";
import type { BudgetModel } from "./types";

/**
 * "Ướm" kết quả quảng cáo: chi X đồng thì thu về khoảng bao nhiêu. Khớp từ số liệu theo ngày của CHÍNH người dùng:
 * giá trị mỗi ngày ≈ giá trị0 × (chi mỗi ngày / chi0)^b. b ≤ 1 nghĩa là chi nhiều hơn thì hiệu quả mỗi đồng giảm dần (đúng với quảng cáo thật);
 * chỉ ước lượng b từ dữ liệu khi chi tiêu các ngày đủ khác nhau, còn không dùng mức thận trọng 0,85. Kết quả luôn là KHOẢNG, rộng ra khi
 * hiệu quả từng ngày dao động mạnh hoặc khi ngân sách vượt xa mức đã từng chi. Đây là ước tính từ quá khứ, không phải cam kết.
 */
export const MIN_FIT_DAYS = 14;
export const DEFAULT_ELASTICITY = 0.85;
const MIN_SD_LOG_SPEND = 0.25;
const MIN_CORR = 0.3;

export interface DayPoint {
  spend: number;
  value: number;
}

const sd = (xs: number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
};
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

export function fitBudgetModel(points: DayPoint[], scope: BudgetModel["scope"], label: string): BudgetModel | null {
  const pts = points.filter((p) => p.spend > 0 && Number.isFinite(p.value) && p.value >= 0);
  if (pts.length < MIN_FIT_DAYS) return null;
  const spendTotal = pts.reduce((s, p) => s + p.spend, 0);
  const valueTotal = pts.reduce((s, p) => s + p.value, 0);
  if (spendTotal <= 0 || valueTotal <= 0) return null;
  const ratios = pts.map((p) => p.value / p.spend);
  const meanRatio = mean(ratios);
  const cv = meanRatio > 0 ? sd(ratios) / meanRatio : 0;
  let b = DEFAULT_ELASTICITY;
  let fitted = false;
  const pos = pts.filter((p) => p.value > 0);
  if (pos.length >= MIN_FIT_DAYS) {
    const xs = pos.map((p) => Math.log(p.spend));
    const ys = pos.map((p) => Math.log(p.value));
    const sx = sd(xs);
    const sy = sd(ys);
    if (sx >= MIN_SD_LOG_SPEND && sy > 0) {
      const mx = mean(xs);
      const my = mean(ys);
      const cov = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / (xs.length - 1);
      const corr = cov / (sx * sy);
      if (corr >= MIN_CORR) {
        b = Math.min(1, Math.max(0.5, cov / (sx * sx)));
        fitted = true;
      }
    }
  }
  const spends = pts.map((p) => p.spend);
  return { scope, label, days: pts.length, spend0: Math.round(spendTotal / pts.length), value0: valueTotal / pts.length, b: r3(b), fitted, cv: r3(cv), minDaily: Math.round(Math.min(...spends)), maxDaily: Math.round(Math.max(...spends)) };
}

export type Confidence = "low" | "medium" | "high";

export interface BudgetEstimate {
  expected: number;
  low: number;
  high: number;
  /** Giá trị thu về trên mỗi đồng chi (ROAS khi giá trị là doanh thu). */
  perUnit: number;
  confidence: Confidence;
  /** Ngân sách mỗi ngày vượt mức đã từng chi: ngoài vùng dữ liệu nên kém chắc chắn. */
  beyondRange: boolean;
  /** Ngân sách mỗi ngày thấp hơn hẳn mức đã từng chi. */
  belowRange: boolean;
  /** Ngân sách mỗi ngày so với mức chi trung bình đã khớp (1 = bằng). */
  ratioToUsual: number;
}

/** Ước tính cho `budget` (tổng tiền) chi đều trong `horizonDays` ngày. null khi đầu vào không hợp lệ. */
export function projectBudget(model: BudgetModel, budget: number, horizonDays: number): BudgetEstimate | null {
  if (!(budget > 0) || !(horizonDays >= 1) || !(model.spend0 > 0)) return null;
  const daily = budget / horizonDays;
  const ratio = daily / model.spend0;
  const expected = model.value0 * ratio ** model.b * horizonDays;
  const beyond = daily > model.maxDaily * 1.05;
  const extrap = beyond ? Math.log(daily / model.maxDaily) : 0;
  const below = daily < model.minDaily * 0.5;
  const noise = (1.28 * model.cv) / Math.sqrt(horizonDays);
  const modelErr = (model.fitted ? 0.1 : 0.2) + 0.3 * extrap + (below ? 0.15 : 0);
  const k = Math.min(0.7, Math.max(0.12, Math.sqrt(noise ** 2 + modelErr ** 2)));
  let confidence: Confidence = "medium";
  if (model.days < 21 || extrap > 0.5 || below || ratio > 1.5 || ratio < 0.5) confidence = "low";
  else if (model.days >= 45 && !beyond && ratio >= 0.7 && ratio <= 1.3 && k <= 0.3) confidence = "high";
  return { expected, low: expected * (1 - k), high: expected * (1 + k), perUnit: expected / budget, confidence, beyondRange: beyond, belowRange: below, ratioToUsual: ratio };
}
