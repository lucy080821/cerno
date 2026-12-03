/**
 * Đánh giá quảng cáo "hiệu quả / tạm ổn / chưa hiệu quả" và mức chuẩn tham chiếu (hàm thuần, dùng cả ở máy chủ lẫn trình duyệt
 * để người dùng đổi mức chuẩn mà kết quả vẫn khớp).
 *
 * Mức chuẩn mặc định là con số PHỔ BIẾN cho bán hàng online, không phải của riêng ngành hay shop của người dùng, nên giao diện luôn nói rõ
 * và cho đổi: tỷ lệ nhấp ~1%, tỷ lệ chuyển đổi (đơn trên lượt nhấp) ~2%, biên lãi gộp trước quảng cáo 30% (=> ROAS hòa vốn 3,33×).
 */
export interface AdBench {
  /** Tỷ lệ nhấp chuẩn 0–1. */
  ctr: number;
  /** Tỷ lệ chuyển đổi chuẩn 0–1 (chuyển đổi / lượt nhấp). */
  cvr: number;
  /** Biên lãi gộp trước quảng cáo 0–1 (giá bán trừ giá vốn và phí sàn, chia giá bán): quyết định ROAS hòa vốn. */
  margin: number;
}

export const DEFAULT_AD_BENCH: AdBench = { ctr: 0.01, cvr: 0.02, margin: 0.3 };
/** ROAS từ mức này × ROAS hòa vốn trở lên được coi là "hiệu quả". */
export const GOOD_FACTOR = 1.3;
/** Khoảng cho phép khi người dùng nhập, để không ra ROAS hòa vốn vô lý. */
export const BENCH_LIMITS = { ctr: [0.001, 0.2], cvr: [0.001, 0.5], margin: [0.02, 0.95] } as const;

export type Verdict = "good" | "ok" | "bad" | "unsure";
/** Lý do chính của kết luận (để giao diện viết câu). */
export type VerdictReason = "roas_good" | "roas_ok" | "roas_low" | "no_result" | "cvr_good" | "cvr_ok" | "cvr_low" | "small" | "no_data";

export interface VerdictInput {
  spend: number;
  revenue: number | null;
  conversions: number | null;
  /** Tỷ lệ chuyển đổi 0–1; null nếu thiếu lượt nhấp. */
  cvr: number | null;
  /** Chi tối thiểu để kết luận (chiến dịch chi ít hơn thì "chưa đủ dữ liệu"). */
  minSpend: number;
}

export interface VerdictResult {
  verdict: Verdict;
  reason: VerdictReason;
}

const clamp = (x: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, x));

/** Đưa mức chuẩn người dùng nhập về khoảng hợp lệ; giá trị hỏng thì dùng mặc định. */
export function cleanBench(raw: Partial<Record<keyof AdBench, unknown>> | null | undefined): AdBench {
  const pick = (k: keyof AdBench) => {
    const v = raw?.[k];
    return typeof v === "number" && Number.isFinite(v) ? clamp(v, BENCH_LIMITS[k]) : DEFAULT_AD_BENCH[k];
  };
  return { ctr: pick("ctr"), cvr: pick("cvr"), margin: pick("margin") };
}

/** ROAS hòa vốn = 1 / biên lãi gộp: dưới mức này mỗi đồng quảng cáo làm shop lỗ. */
export const breakEvenRoas = (b: AdBench): number => 1 / b.margin;
/** ROAS từ mức này trở lên là "hiệu quả". */
export const goodRoas = (b: AdBench): number => breakEvenRoas(b) * GOOD_FACTOR;

/**
 * Kết luận cho một chiến dịch, nền tảng hoặc cả tài khoản.
 * - Có doanh thu: so ROAS với ROAS hòa vốn (chi mà không ra đơn/doanh thu nào là "chưa hiệu quả").
 * - Không có doanh thu nhưng có chuyển đổi: so tỷ lệ chuyển đổi với mức chuẩn.
 * - Không có gì để so, hoặc chi quá ít: chưa đủ dữ liệu (không đoán).
 */
export function judge(x: VerdictInput, bench: AdBench): VerdictResult {
  if (x.spend < x.minSpend) return { verdict: "unsure", reason: "small" };
  const hasRev = x.revenue !== null;
  const hasConv = x.conversions !== null;
  if (hasRev) {
    if (x.revenue === 0 && (!hasConv || x.conversions === 0)) return { verdict: "bad", reason: "no_result" };
    const roas = (x.revenue as number) / x.spend;
    if (roas >= goodRoas(bench)) return { verdict: "good", reason: "roas_good" };
    if (roas >= breakEvenRoas(bench)) return { verdict: "ok", reason: "roas_ok" };
    return { verdict: "bad", reason: "roas_low" };
  }
  if (hasConv) {
    if (x.conversions === 0) return { verdict: "bad", reason: "no_result" };
    if (x.cvr === null) return { verdict: "unsure", reason: "no_data" };
    if (x.cvr >= bench.cvr) return { verdict: "good", reason: "cvr_good" };
    if (x.cvr >= bench.cvr * 0.5) return { verdict: "ok", reason: "cvr_ok" };
    return { verdict: "bad", reason: "cvr_low" };
  }
  return { verdict: "unsure", reason: "no_data" };
}

export interface BenchCheck {
  /** Dưới mức chuẩn (null = không có số để so). */
  ctrLow: boolean | null;
  cvrLow: boolean | null;
}

/** So tỷ lệ nhấp và tỷ lệ chuyển đổi của một dòng với mức chuẩn. */
export function checkBench(ctr: number | null, cvr: number | null, bench: AdBench): BenchCheck {
  return { ctrLow: ctr === null ? null : ctr < bench.ctr, cvrLow: cvr === null ? null : cvr < bench.cvr };
}
