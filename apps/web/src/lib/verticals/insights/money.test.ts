import { describe, expect, it } from "vitest";
import { analyzeAds, analyzeSeo, analyzeWeb, expectedCtr, fitBudgetModel, projectBudget } from "./index";
import { adCtx, adRows, qctx, seoRows, wctx, webRows } from "./fixtures";
import type { BudgetModel, InsightReport } from "./types";

const find = (r: InsightReport, kind: string) => r.insights.find((i) => i.kind === kind);

describe("quảng cáo: tiền thất thoát, dồn ngân sách, mỏi, xu hướng", () => {
  const r = analyzeAds(adCtx(adRows()));
  it("nêu số tiền thất thoát của chiến dịch không ra kết quả và chiến dịch lỗ", () => {
    const w = find(r, "ad_waste")!;
    expect(w).toBeTruthy();
    expect(w.tone).toBe("warn");
    expect(w.params.n).toBe(2);
    expect(String(w.params.name1)).toContain("Nhận diện");
    expect(w.params.kind1).toBe("no_result");
    // 28 ngày: Nhận diện chi ~150k × 28, Thử nghiệm lỗ ~60% của ~200k × 28.
    expect(Number(w.params.loss)).toBeGreaterThan(5_000_000);
  });
  it("gợi ý dồn từ chiến dịch kém sang chiến dịch tốt, có chiết khấu và lãi ước tính dương", () => {
    const x = find(r, "ad_reallocate")!;
    expect(x).toBeTruthy();
    expect(String(x.params.best)).toContain("Bán chạy");
    expect(String(x.params.worst)).toContain("Thử nghiệm");
    expect(x.params.haircut).toBe(0.5);
    expect(Number(x.params.gain)).toBeGreaterThan(0);
    // Chuyển 20% chi của chiến dịch kém.
    expect(Number(x.params.move)).toBeGreaterThan(0);
  });
  it("phát hiện chiến dịch mỏi (CTR tụt) và so sánh nền tảng", () => {
    const f = r.insights.find((i) => i.kind === "ad_fatigue");
    expect(f?.subject).toContain("Kéo khách");
    expect(Number(f!.params.ctr)).toBeLessThan(Number(f!.params.prevCtr));
    const p = find(r, "ad_platform")!;
    expect(p.params.best).toBe("Facebook");
    expect(p.params.worst).toBe("Google");
  });
  it("tỷ lệ chuyển đổi = chuyển đổi / lượt nhấp, ở thẻ, từng chiến dịch và đánh giá tổng", () => {
    const cvr = r.tiles.find((t) => t.key === "ad_cvr")!;
    expect(cvr.ratio).toBe(true);
    expect(cvr.value).toBeGreaterThan(0);
    const camp = r.blocks.find((b) => b.type === "campaigns")!;
    if (camp.type !== "campaigns") throw new Error("thiếu bảng chiến dịch");
    const best = camp.rows.find((c) => c.name === "Bán chạy")!;
    // Bán chạy: ~8 chuyển đổi trên ~600 lượt nhấp mỗi ngày (xấp xỉ 1,3%).
    expect(best.cvr).toBeGreaterThan(0.01);
    expect(best.cvr).toBeLessThan(0.02);
    expect(camp.minSpend).toBeGreaterThan(0);
    const v = r.blocks.find((b) => b.type === "ad_verdict")!;
    if (v.type !== "ad_verdict") throw new Error("thiếu khối đánh giá");
    expect(v.total.cvr).toBeCloseTo(cvr.value as number, 6);
    expect(v.platforms.map((p) => p.name).sort()).toEqual(["Facebook", "Google"]);
    expect(v.bench).toEqual({ ctr: 0.01, cvr: 0.02, margin: 0.3 });
  });
  it("thẻ số liệu: chi, doanh thu, ROAS, CPA, CTR, tỷ lệ chuyển đổi", () => {
    expect(r.tiles.map((t) => t.key)).toEqual(["ad_spend", "ad_revenue", "ad_roas", "ad_cpa", "ad_ctr", "ad_cvr"]);
    expect(r.tiles.find((t) => t.key === "ad_cpa")!.lowerIsBetter).toBe(true);
  });
  it("không có cột doanh thu thì không bịa ROAS, chuyển sang CPA và ghi chú", () => {
    const rows = adRows().map(({ R: _r, ...x }) => x);
    const ctx = adCtx(rows);
    delete ctx.col.doanh_thu_qc;
    const rep = analyzeAds(ctx);
    expect(rep.notes.some((n) => n.kind === "no_revenue")).toBe(true);
    expect(rep.tiles.some((t) => t.key === "ad_roas" || t.key === "ad_revenue")).toBe(false);
    expect(find(rep, "ad_reallocate")).toBeUndefined();
  });
  it("dữ liệu ngắn: ghi chú thay vì suy diễn kỳ trước", () => {
    const rep = analyzeAds(adCtx(adRows(10)));
    expect(rep.notes.some((n) => n.kind === "short_data")).toBe(true);
    expect(rep.insights.some((i) => i.kind === "ad_trend" || i.kind === "ad_fatigue")).toBe(false);
  });
  it("xu hướng: chi tăng mà hiệu quả giảm thì báo kèm số tiền mất", () => {
    const rows = adRows().map((x) => {
      const days = (Date.parse("2026-12-01T00:00:00Z") - Date.parse(`${x.N as string}T00:00:00Z`)) / 86_400_000;
      return days < 28 ? { ...x, S: Math.round((x.S as number) * 1.5), R: Math.round((x.R as number) * 0.8) } : x;
    });
    const t = find(analyzeAds(adCtx(rows)), "ad_trend")!;
    expect(t.params.dir).toBe("spend_up_eff_down");
    expect(Number(t.params.lost)).toBeGreaterThan(0);
  });
});

describe("ước lượng theo ngân sách (ướm)", () => {
  const model = (patch: Partial<BudgetModel> = {}): BudgetModel => ({ scope: "all", label: "", days: 60, spend0: 1_000_000, value0: 3_000_000, b: 0.85, fitted: true, cv: 0.2, minDaily: 600_000, maxDaily: 1_400_000, ...patch });
  it("chi đúng mức thường ngày thì ra đúng giá trị thường ngày, và khoảng ôm lấy kết quả", () => {
    const e = projectBudget(model(), 30_000_000, 30)!;
    expect(e.expected).toBeCloseTo(90_000_000, -3);
    expect(e.low).toBeLessThan(e.expected);
    expect(e.high).toBeGreaterThan(e.expected);
    expect(e.perUnit).toBeCloseTo(3, 5);
    expect(e.confidence).toBe("high");
  });
  it("gấp đôi ngân sách thì thu về ít hơn gấp đôi (hiệu quả giảm dần), vượt vùng dữ liệu thì khoảng rộng hơn và kém tin cậy", () => {
    const base = projectBudget(model(), 30_000_000, 30)!;
    const dbl = projectBudget(model(), 60_000_000, 30)!;
    expect(dbl.expected).toBeGreaterThan(base.expected);
    expect(dbl.expected).toBeLessThan(base.expected * 2);
    expect(dbl.perUnit).toBeLessThan(base.perUnit);
    expect(dbl.beyondRange).toBe(true);
    expect((dbl.high - dbl.low) / dbl.expected).toBeGreaterThan((base.high - base.low) / base.expected);
    expect(dbl.confidence).toBe("low");
  });
  it("đầu vào sai thì trả null; khoảng không vượt biên", () => {
    expect(projectBudget(model(), 0, 30)).toBeNull();
    expect(projectBudget(model(), 1000, 0)).toBeNull();
    const wide = projectBudget(model({ cv: 5 }), 30_000_000, 1)!;
    expect(wide.low).toBeGreaterThanOrEqual(wide.expected * 0.3 - 1);
  });
  it("khớp từ dữ liệu: ít ngày thì không khớp; chi tiêu gần như không đổi thì dùng mức thận trọng 0,85", () => {
    expect(fitBudgetModel([{ spend: 100, value: 300 }], "all", "")).toBeNull();
    const flat = Array.from({ length: 30 }, (_, i) => ({ spend: 100 + (i % 3), value: 300 + (i % 5) }));
    const m = fitBudgetModel(flat, "all", "x")!;
    expect(m.fitted).toBe(false);
    expect(m.b).toBe(0.85);
  });
  it("khớp từ dữ liệu: hiệu quả giảm dần được nhận ra và b nằm trong 0,5–1", () => {
    const pts = Array.from({ length: 40 }, (_, i) => { const s = 100 * (1 + i / 10); return { spend: s, value: 5 * s ** 0.7 }; });
    const m = fitBudgetModel(pts, "all", "")!;
    expect(m.fitted).toBe(true);
    expect(m.b).toBeGreaterThanOrEqual(0.5);
    expect(m.b).toBeLessThanOrEqual(1);
    expect(m.b).toBeCloseTo(0.7, 1);
  });
  it("báo cáo quảng cáo có khối mô hình cho cả tài khoản, nền tảng và chiến dịch", () => {
    const b = analyzeAds(adCtx(adRows())).blocks.find((x) => x.type === "budget");
    expect(b && b.type === "budget" && b.models.map((m) => m.scope)).toEqual(expect.arrayContaining(["all", "platform", "campaign"]));
  });
});

describe("website: nguồn, trang, xu hướng", () => {
  const r = analyzeWeb(wctx(webRows()));
  it("nguồn nhỏ mà chuyển đổi tốt đáng đầu tư, nguồn lớn mà gần như không chuyển đổi là rò rỉ", () => {
    const best = find(r, "web_source_best")!;
    expect(best.subject).toBe("Email");
    expect(Number(best.params.gain)).toBeGreaterThan(0);
    const weak = find(r, "web_source_weak")!;
    expect(weak.subject).toBe("Facebook");
    expect(Number(weak.params.gap)).toBeGreaterThan(0);
  });
  it("trang thoát cao được tính số lượt khách mất so với trang bình thường", () => {
    const l = find(r, "web_page_leak")!;
    expect(l.subject).toBe("/gia");
    expect(Number(l.params.leak)).toBeGreaterThan(100);
  });
  it("lượt truy cập tăng mà chuyển đổi không tăng thì cảnh báo", () => {
    const t = find(r, "web_trend")!;
    expect(t.params.dir).toBe("traffic_no_conv");
    expect(Number(t.params.lostConv)).toBeGreaterThan(0);
  });
  it("thẻ số liệu và khối bảng", () => {
    expect(r.tiles.map((t) => t.key)).toEqual(["web_sessions", "web_conversions", "web_cr", "web_bounce"]);
    expect(r.blocks.map((b) => b.type)).toEqual(expect.arrayContaining(["sources", "pages", "line"]));
  });
});

describe("Search Console: từ khoá gần top, CTR thấp, mất lượt nhấp", () => {
  const r = analyzeSeo(qctx(seoRows()));
  it("đường cong CTR giảm dần theo vị trí", () => {
    expect(expectedCtr(1)).toBeGreaterThan(expectedCtr(2));
    expect(expectedCtr(10)).toBeGreaterThan(expectedCtr(15));
    expect(expectedCtr(30)).toBeGreaterThan(0);
  });
  it("từ khoá vị trí ~12 nhiều hiển thị là cơ hội, có số lượt nhấp thêm mỗi tháng", () => {
    const q = find(r, "seo_quickwins")!;
    expect(q.params.name1).toBe("giày chạy bộ");
    expect(Number(q.params.total)).toBeGreaterThan(100);
  });
  it("từ khoá đã trên trang 1 nhưng CTR thấp được chỉ ra", () => {
    const g = find(r, "seo_ctr_gap")!;
    expect(g.params.name1).toBe("mua giày");
    expect(Number(g.params.gain1)).toBeGreaterThan(0);
  });
  it("từ khoá mất lượt nhấp so với kỳ trước", () => {
    const d = find(r, "seo_decline")!;
    expect(d.params.name1).toBe("giày nam");
    expect(Number(d.params.lost)).toBeGreaterThan(40);
  });
  it("không có cột vị trí thì không đoán cơ hội xếp hạng", () => {
    const ctx = qctx(seoRows());
    delete ctx.col.vi_tri;
    const rep = analyzeSeo(ctx);
    expect(rep.notes.some((n) => n.kind === "no_position")).toBe(true);
    expect(rep.insights.some((i) => i.kind === "seo_quickwins" || i.kind === "seo_ctr_gap")).toBe(false);
  });
});
