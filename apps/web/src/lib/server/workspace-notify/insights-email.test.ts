import { describe, expect, it } from "vitest";
import { analyzeAds, analyzeSeo, analyzeSocialDaily, analyzeVideos, analyzeWeb } from "@/lib/verticals/insights";
import { adCtx, adRows, dailyRows, qctx, sctx, seoRows, vctx, videoRows, wctx, webRows } from "@/lib/verticals/insights/fixtures";
import { buildEmailInsights, enNumbers, MAX_EMAIL_INSIGHTS } from "./insights-email";

describe("enNumbers", () => {
  it("đổi số và đơn vị kiểu Việt sang kiểu Anh", () => {
    expect(enNumbers("median of 8,3 nghìn views")).toBe("median of 8.3K views");
    expect(enNumbers("1,2 triệu và 3 tỷ")).toBe("1.2M và 3B");
    expect(enNumbers("1.234.567 reach, 12,5% up")).toBe("1,234,567 reach, 12.5% up");
    expect(enNumbers("up 62% on 10/11/2026")).toBe("up 62% on 10/11/2026");
  });
  it("không đụng vào tên video/chủ đề trong ngoặc kép", () => {
    expect(enNumbers('"Top 1,000 tips" got 8,3 nghìn views')).toBe('"Top 1,000 tips" got 8.3K views');
  });
});

describe("buildEmailInsights", () => {
  const reports = [analyzeVideos(vctx(videoRows())), analyzeSocialDaily(sctx(dailyRows()))];
  const items = buildEmailInsights(reports);

  it("lấy tối đa 3 điểm chính, mỗi cái có chữ cho cả hai ngôn ngữ", () => {
    expect(items.length).toBe(MAX_EMAIL_INSIGHTS);
    for (const it of items) {
      for (const lang of ["vi", "en"] as const) {
        expect(it[lang].title).not.toBe("");
        expect(it[lang].detail).not.toBe("");
        expect(it[lang].tryIt).not.toBe("");
        expect(`${it[lang].title}${it[lang].detail}${it[lang].tryIt}`).not.toMatch(/undefined|NaN|\[object/);
      }
    }
  });
  it("bản tiếng Anh là tiếng Anh thật (không còn chữ Việt có dấu ngoài tên dữ liệu) và số kiểu Anh", () => {
    const strip = (s: string) => s.replace(/"[^"]*"/g, "");
    for (const it of items) {
      const en = strip(`${it.en.title} ${it.en.detail} ${it.en.tryIt}`);
      expect(en, en).not.toMatch(/[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i);
      expect(en).not.toMatch(/nghìn|triệu/);
    }
  });
  it("trùng với trang: cùng nhận định đứng đầu và cùng câu chữ tiếng Việt", async () => {
    const { headlines } = await import("@/lib/verticals/insights");
    const { insightText } = await import("@/components/vertical/insight-text");
    const top = headlines(reports.flatMap((r) => r.insights), 3);
    expect(items.map((i) => i.vi.title)).toEqual(top.map((i) => insightText(i).title));
  });
  it("không có nhận định nào thì trả danh sách rỗng", () => {
    expect(buildEmailInsights([])).toEqual([]);
    expect(buildEmailInsights([analyzeVideos(vctx(videoRows(4)))])).toEqual([]);
  });
});

describe("nhận định của ad và digital trong email", () => {
  // Tên chiến dịch/từ khoá/nguồn là dữ liệu người dùng (không dịch): bỏ chúng đi trước khi kiểm tra chữ Việt còn sót.
  const DATA = /"[^"]*"|Nhận diện \(Google\)|Thử nghiệm \(Google\)|Bán chạy \(Facebook\)|Kéo khách \(Facebook\)|Trực tiếp/g;
  const strip = (s: string) => s.replace(DATA, "");
  const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const cases: [string, ReturnType<typeof analyzeAds>[]][] = [
    ["ad", [analyzeAds(adCtx(adRows()))]],
    ["web", [analyzeWeb(wctx(webRows()))]],
    ["seo", [analyzeSeo(qctx(seoRows()))]],
  ];
  for (const [name, reports] of cases) {
    it(`${name}: có điểm chính, đủ hai ngôn ngữ, tiếng Anh thật và số tiền kiểu Anh`, () => {
      const items = buildEmailInsights(reports);
      expect(items.length).toBeGreaterThan(0);
      for (const it of items) {
        const en = strip(`${it.en.title} ${it.en.detail} ${it.en.tryIt}`);
        expect(en, en).not.toMatch(VI);
        expect(en).not.toMatch(/triệu|nghìn|đồng|undefined|NaN/);
        expect(`${it.vi.title}${it.vi.detail}`).not.toMatch(/undefined|NaN/);
      }
    });
  }
  it("ad: điểm chính đầu tiên là số tiền thất thoát, viết bằng VND ở bản tiếng Anh", () => {
    const [first] = buildEmailInsights([analyzeAds(adCtx(adRows()))]);
    expect(first!.vi.title).toContain("chi quảng cáo chưa mang lại kết quả");
    expect(first!.en.title).toMatch(/of ad spend has brought no result/);
    expect(first!.en.title).toMatch(/\d(\.\d)?M VND/);
  });
});
