import { describe, expect, it } from "vitest";
import { breakEvenRoas, checkBench, cleanBench, DEFAULT_AD_BENCH, goodRoas, judge, type VerdictInput } from "./ad-verdict";

const B = DEFAULT_AD_BENCH; // biên lãi 30% => hòa vốn 3,33; hiệu quả từ 4,33
const base: VerdictInput = { spend: 1_000_000, revenue: 0, conversions: 0, cvr: null, minSpend: 100_000 };

describe("đánh giá hiệu quả quảng cáo", () => {
  it("ROAS hòa vốn = 1 / biên lãi, mức hiệu quả = hòa vốn × 1,3", () => {
    expect(breakEvenRoas(B)).toBeCloseTo(3.333, 2);
    expect(goodRoas(B)).toBeCloseTo(4.333, 2);
    expect(breakEvenRoas({ ...B, margin: 0.5 })).toBe(2);
  });
  it("có doanh thu: dưới hòa vốn là không hiệu quả, giữa là tạm ổn, từ mức hiệu quả là có hiệu quả", () => {
    expect(judge({ ...base, revenue: 3_000_000, conversions: 5 }, B)).toEqual({ verdict: "bad", reason: "roas_low" });
    expect(judge({ ...base, revenue: 3_500_000, conversions: 5 }, B)).toEqual({ verdict: "ok", reason: "roas_ok" });
    expect(judge({ ...base, revenue: 4_500_000, conversions: 5 }, B)).toEqual({ verdict: "good", reason: "roas_good" });
  });
  it("đúng biên: bằng hòa vốn là tạm ổn, bằng mức hiệu quả là có hiệu quả", () => {
    expect(judge({ ...base, revenue: 1_000_000 * breakEvenRoas(B), conversions: 1 }, B).verdict).toBe("ok");
    expect(judge({ ...base, revenue: 1_000_000 * goodRoas(B), conversions: 1 }, B).verdict).toBe("good");
  });
  it("đổi biên lãi thì kết luận đổi theo (cùng một chiến dịch)", () => {
    const x: VerdictInput = { ...base, revenue: 3_000_000, conversions: 9 }; // ROAS 3,0
    expect(judge(x, { ...B, margin: 0.3 }).verdict).toBe("bad");
    expect(judge(x, { ...B, margin: 0.5 }).verdict).toBe("good"); // hòa vốn 2, hiệu quả từ 2,6
  });
  it("chi tiền mà không có doanh thu lẫn chuyển đổi là không hiệu quả", () => {
    expect(judge(base, B)).toEqual({ verdict: "bad", reason: "no_result" });
  });
  it("chi quá ít thì chưa đủ dữ liệu, không đoán", () => {
    expect(judge({ ...base, spend: 50_000, revenue: 0 }, B)).toEqual({ verdict: "unsure", reason: "small" });
  });
  it("không có cột doanh thu thì dùng tỷ lệ chuyển đổi so với mức chuẩn", () => {
    const x = { ...base, revenue: null, conversions: 20 };
    expect(judge({ ...x, cvr: 0.03 }, B).verdict).toBe("good");
    expect(judge({ ...x, cvr: 0.015 }, B).verdict).toBe("ok");
    expect(judge({ ...x, cvr: 0.005 }, B).verdict).toBe("bad");
    expect(judge({ ...x, cvr: null }, B)).toEqual({ verdict: "unsure", reason: "no_data" });
    expect(judge({ ...base, revenue: null, conversions: 0 }, B)).toEqual({ verdict: "bad", reason: "no_result" });
  });
  it("không có cả doanh thu lẫn chuyển đổi thì chưa kết luận", () => {
    expect(judge({ ...base, revenue: null, conversions: null }, B)).toEqual({ verdict: "unsure", reason: "no_data" });
  });
  it("cleanBench kéo giá trị về khoảng hợp lệ và bỏ giá trị hỏng", () => {
    expect(cleanBench({ margin: 0 })).toEqual({ ...B, margin: 0.02 });
    expect(cleanBench({ margin: 5, ctr: -1, cvr: Number.NaN })).toEqual({ margin: 0.95, ctr: 0.001, cvr: B.cvr });
    expect(cleanBench({ margin: "abc" as unknown as number })).toEqual(B);
    expect(cleanBench(null)).toEqual(B);
  });
  it("checkBench so tỷ lệ nhấp và tỷ lệ chuyển đổi với mức chuẩn", () => {
    expect(checkBench(0.02, 0.01, B)).toEqual({ ctrLow: false, cvrLow: true });
    expect(checkBench(null, null, B)).toEqual({ ctrLow: null, cvrLow: null });
  });
});
