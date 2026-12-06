import { breakEvenRoas, type AdBench } from "./ad-verdict";

/**
 * "Dồn tiền vào một sản phẩm hay rải đều cho nhiều sản phẩm?" (hàm thuần, chạy cả ở máy chủ lẫn trình duyệt để đổi biên lãi là tính lại).
 *
 * Mỗi chiến dịch được coi là một sản phẩm / mẫu quảng cáo đang thử. Kết luận dựa trên SỐ ĐƠN ĐÃ CÓ chứ không chỉ ROAS hiện tại: với vài đơn,
 * ROAS dao động rất mạnh, nên ta coi số chuyển đổi là biến Poisson và lấy cận dưới / cận trên một phía 90%:
 *  - Thắng (nên dồn): ngay cả cận DƯỚI của ROAS vẫn trên mức hòa vốn.
 *  - Thua (nên dừng): ngay cả cận TRÊN vẫn dưới mức hòa vốn. Chi mà 0 đơn thì cận trên là 2,3 đơn, nên quy tắc này trùng với kinh nghiệm
 *    "chi quá ~2,3 lần chi phí hòa vốn cho một đơn mà chưa ra đơn nào thì dừng".
 *  - Đang thử: chưa đủ dữ liệu, kèm số tiền cần chi thêm để biết (giả định hiệu quả giữ như hiện tại).
 *  - Sát hòa vốn: chi thêm rất nhiều vẫn không tách được khỏi mức hòa vốn.
 * Thiếu cột doanh thu nhưng có chuyển đổi + lượt nhấp: so tỷ lệ chuyển đổi với mức chuẩn theo cùng cách.
 */

export interface ScaleRow {
  name: string;
  platform: string;
  spend: number;
  clicks: number;
  conversions: number | null;
  revenue: number | null;
}

export type ScaleStatus = "winner" | "loser" | "testing" | "breakeven";
export type ScaleMode = "roas" | "cvr";

export interface ScaleItem extends ScaleRow {
  status: ScaleStatus;
  /** ROAS (chế độ roas) hoặc tỷ lệ chuyển đổi (chế độ cvr) hiện tại; null nếu chưa có. */
  value: number | null;
  /** Cận dưới / cận trên một phía 90%, cùng đơn vị với `value`. */
  low: number | null;
  high: number | null;
  /** Chi thêm khoảng bao nhiêu để kết luận (chỉ với "testing"); null = không ước được. */
  needMore: number | null;
}

export interface ScaleAdvice {
  /** dồn vào sản phẩm thắng | chưa có sản phẩm thắng: thử tập trung | đang rải quá mỏng */
  headline: "focus" | "test_focused" | "too_thin" | "no_data";
  /** Ngân sách mỗi ngày dùng để chia (người dùng nhập, mặc định = chi trung bình mỗi ngày hiện tại). */
  dailyBudget: number;
  /** Chi phí hòa vốn cho một đơn (giá trị đơn trung bình × biên lãi gộp); null nếu không tính được. */
  breakEvenCpa: number | null;
  /** Số tiền nên chi cho MỘT sản phẩm thử để biết thắng/thua. */
  testCost: number | null;
  /** Số sản phẩm nên thử cùng lúc với ngân sách thử trong `testDays` ngày. */
  maxTests: number;
  testDays: number;
  /** Phần ngân sách mỗi ngày cho sản phẩm thắng và cho việc thử. */
  winnerShare: number;
  testShare: number;
  /** Ngân sách mỗi ngày gợi ý cho từng dòng (theo tên + nền tảng). */
  allocation: { name: string; platform: string; status: ScaleStatus; daily: number }[];
  /** Số chiến dịch đang thử mà ngân sách hiện tại chia mỗi cái không đủ để kết luận trong `testDays` ngày. */
  underfunded: number;
}

export interface ScalePlan {
  mode: ScaleMode | null;
  items: ScaleItem[];
  advice: ScaleAdvice;
}

/** z một phía 90%. */
const Z = 1.2816;
/** Cận trên một phía 90% khi chưa có chuyển đổi nào: -ln(0,1). */
const ZERO_UPPER = Math.log(10);
/** Chi thêm tối đa bao nhiêu lần chi hiện tại khi ước "cần chi thêm bao nhiêu" (quá mức này coi là sát hòa vốn). */
const MAX_SCALE = 20;
/** Tìm "cần chi thêm" tới tối đa bấy nhiêu lần chi hiện tại. */
const MAX_SEARCH = 100;
/** Phải có ít nhất bấy nhiêu đơn mới được gọi là "sát hòa vốn" (ít hơn thì vẫn là đang thử, cần thêm dữ liệu). */
const BREAKEVEN_MIN_CONV = 10;
/** Số ngày để thử một lượt sản phẩm. */
export const TEST_DAYS = 7;
/** Số tiền thử một sản phẩm = bội số này × chi phí hòa vốn cho một đơn (đủ để 0 đơn là dừng được). */
export const TEST_MULTIPLE = 3;

/** Cận dưới / cận trên một phía của số sự kiện Poisson đã đếm được `c` (xấp xỉ Wilson–Hilferty). */
export function poissonBounds(c: number): { low: number; high: number } {
  if (c <= 0) return { low: 0, high: ZERO_UPPER };
  const low = c * (1 - 1 / (9 * c) - Z / (3 * Math.sqrt(c))) ** 3;
  const c1 = c + 1;
  const high = c1 * (1 - 1 / (9 * c1) + Z / (3 * Math.sqrt(c1))) ** 3;
  return { low: Math.max(0, low), high };
}

interface Judge {
  status: ScaleStatus;
  value: number | null;
  low: number | null;
  high: number | null;
}

/** Kết luận một dòng với số chuyển đổi `conv`, quy đổi bằng `per` (ROAS = conv × giá trị đơn / chi; CVR = conv / lượt nhấp). */
function decide(conv: number, per: number, target: number): Judge {
  const b = poissonBounds(conv);
  const value = conv > 0 ? conv * per : null;
  const low = b.low * per;
  const high = b.high * per;
  if (low >= target && conv > 0) return { status: "winner", value, low, high };
  if (high < target) return { status: "loser", value, low, high };
  return { status: "testing", value, low, high };
}

/** Tách đơn vị so sánh của một dòng: chế độ roas dùng giá trị đơn của chính dòng (chưa có đơn thì giá trị đơn chung). */
function perUnit(r: ScaleRow, mode: ScaleMode, aov: number | null): number | null {
  if (mode === "cvr") return r.clicks > 0 ? 1 / r.clicks : null;
  if (r.spend <= 0) return null;
  const own = r.conversions && r.conversions > 0 && r.revenue !== null ? r.revenue / r.conversions : null;
  const v = own ?? aov;
  return v ? v / r.spend : null;
}

export function planScale(rows: ScaleRow[], bench: AdBench, opts: { days: number; dailyBudget?: number | null }): ScalePlan {
  const live = rows.filter((r) => r.spend > 0);
  const totalSpend = live.reduce((n, r) => n + r.spend, 0);
  const hasConv = live.some((r) => r.conversions !== null);
  const hasRev = live.some((r) => r.revenue !== null);
  const hasClicks = live.some((r) => r.clicks > 0);
  const mode: ScaleMode | null = hasConv && hasRev ? "roas" : hasConv && hasClicks ? "cvr" : null;
  const days = Math.max(1, opts.days);
  const dailyBudget = opts.dailyBudget && opts.dailyBudget > 0 ? opts.dailyBudget : totalSpend / days;

  const totalConv = live.reduce((n, r) => n + (r.conversions ?? 0), 0);
  const totalRev = live.reduce((n, r) => n + (r.revenue ?? 0), 0);
  const totalClicks = live.reduce((n, r) => n + r.clicks, 0);
  const aov = mode === "roas" && totalConv > 0 ? totalRev / totalConv : null;
  const target = mode === "roas" ? breakEvenRoas(bench) : bench.cvr;
  const breakEvenCpa = aov !== null ? aov * bench.margin : null;
  // Chế độ cvr: chi phí để có đủ lượt nhấp kết luận được = lượt nhấp cần × chi phí mỗi lượt nhấp chung.
  const cpc = totalClicks > 0 ? totalSpend / totalClicks : null;
  const testCost = mode === "roas" ? (breakEvenCpa !== null ? breakEvenCpa * TEST_MULTIPLE : null) : mode === "cvr" && cpc !== null ? (TEST_MULTIPLE / bench.cvr) * cpc : null;

  const items: ScaleItem[] = live
    .map((r): ScaleItem => {
      const conv = r.conversions ?? 0;
      const per = mode ? perUnit(r, mode, aov) : null;
      if (!mode || per === null) return { ...r, status: "testing", value: null, low: null, high: null, needMore: testCost !== null ? Math.max(0, testCost - r.spend) : null };
      const j = decide(conv, per, target);
      let needMore: number | null = null;
      let status = j.status;
      if (status === "testing") {
        if (conv === 0) {
          // Chưa có đơn: chi tới khi cận trên (2,3 đơn) vẫn dưới hòa vốn thì dừng.
          needMore = testCost !== null ? Math.max(0, (ZERO_UPPER / TEST_MULTIPLE) * testCost - r.spend) : null;
        } else {
          // Giả định hiệu quả giữ như hiện tại: số đơn và chi (hoặc lượt nhấp) tăng cùng tỉ lệ k.
          needMore = null;
          let k = 1.25;
          for (; k <= MAX_SEARCH; k *= 1.25) {
            if (decide(conv * k, per / k, target).status !== "testing") {
              needMore = r.spend * (k - 1);
              break;
            }
          }
          // Đã có khá nhiều đơn mà chi thêm gấp nhiều lần vẫn không tách được khỏi hòa vốn: coi là sát hòa vốn.
          if (conv >= BREAKEVEN_MIN_CONV && (needMore === null || k > MAX_SCALE)) {
            status = "breakeven";
            needMore = null;
          }
        }
      }
      return { ...r, status, value: j.value, low: j.low, high: j.high, needMore };
    })
    .sort((a, b) => b.spend - a.spend);

  const winners = items.filter((i) => i.status === "winner");
  const testing = items.filter((i) => i.status === "testing");
  const maxTests = testCost && testCost > 0 ? Math.max(1, Math.floor((dailyBudget * (winners.length ? 0.25 : 1) * TEST_DAYS) / testCost)) : Math.max(1, testing.length);
  const testsToRun = Math.min(testing.length, maxTests);
  const winnerShare = winners.length === 0 ? 0 : testsToRun === 0 ? 1 : 0.75;
  const testShare = 1 - winnerShare;

  // Sản phẩm thắng chia theo cận dưới (thận trọng: thắng chắc hơn được nhiều hơn); sản phẩm thử ưu tiên dòng đã có đơn, rồi chi nhiều hơn.
  const allocation: ScaleAdvice["allocation"] = [];
  const wWeight = winners.map((w) => Math.max(1e-9, (w.low ?? 0) * Math.max(w.spend, 1)));
  const wSum = wWeight.reduce((n, x) => n + x, 0);
  winners.forEach((w, i) => allocation.push({ name: w.name, platform: w.platform, status: w.status, daily: (dailyBudget * winnerShare * wWeight[i]) / wSum }));
  const picked = [...testing].sort((a, b) => (b.conversions ?? 0) - (a.conversions ?? 0) || b.spend - a.spend).slice(0, testsToRun);
  picked.forEach((t) => allocation.push({ name: t.name, platform: t.platform, status: t.status, daily: (dailyBudget * testShare) / picked.length }));
  for (const i of items) if (i.status === "loser" || i.status === "breakeven" || (i.status === "testing" && !picked.includes(i))) allocation.push({ name: i.name, platform: i.platform, status: i.status, daily: 0 });

  // Đang rải quá mỏng: chi mỗi ngày hiện tại cho từng chiến dịch đang thử không đủ để thử xong trong TEST_DAYS ngày.
  const underfunded = testCost ? testing.filter((t) => (t.spend / days) * TEST_DAYS < testCost * 0.5).length : 0;

  const headline: ScaleAdvice["headline"] = !mode || items.length === 0 ? "no_data" : winners.length > 0 ? "focus" : underfunded >= 2 || testing.length > maxTests ? "too_thin" : "test_focused";

  return {
    mode,
    items,
    advice: { headline, dailyBudget, breakEvenCpa, testCost, maxTests, testDays: TEST_DAYS, winnerShare, testShare, allocation, underfunded },
  };
}
