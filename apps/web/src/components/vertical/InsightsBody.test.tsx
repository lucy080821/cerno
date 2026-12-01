import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { analyzeAds, analyzeSeo, analyzeWeb } from "@/lib/verticals/insights";
import { adCtx, adRows, qctx, seoRows, wctx, webRows } from "@/lib/verticals/insights/fixtures";
import { InsightsBody } from "./InsightsView";

const page = (vertical: "ad" | "digital", reports: ReturnType<typeof analyzeAds>[]) => renderToStaticMarkup(<InsightsBody vertical={vertical} data={{ reports: reports.map((report, i) => ({ sourceId: `s${i}`, sourceName: `Nguồn ${i}`, report })) }} />);

describe("trang Phân tích của ad và digital", () => {
  it("ad: hiện tiền thất thoát, bảng chiến dịch và công cụ ước lượng ngân sách có số", () => {
    const html = page("ad", [analyzeAds(adCtx(adRows()))]);
    expect(html).toContain("chi quảng cáo chưa mang lại kết quả");
    expect(html).toContain("Từng chiến dịch");
    expect(html).toContain("Ước lượng theo ngân sách");
    expect(html).toContain("Doanh thu có thể thu về");
    expect(html).toMatch(/Khoảng [\d.,]+ (nghìn|triệu|tỷ)? ?đồng/);
    expect(html).toContain("không phải cam kết");
    expect(html).not.toMatch(/undefined|NaN|Infinity/);
  });
  it("digital: nguồn và trang, từ khoá có cột ước tính lượt nhấp có thể thêm", () => {
    const html = page("digital", [analyzeWeb(wctx(webRows())), analyzeSeo(qctx(seoRows()))]);
    expect(html).toContain("Từng nguồn truy cập");
    expect(html).toContain("Các trang nhiều truy cập");
    expect(html).not.toMatch(/undefined|NaN|Infinity/);
    const seo = page("digital", [analyzeSeo(qctx(seoRows()))]);
    expect(seo).toContain("Từ khoá tìm kiếm");
    expect(seo).toContain("Có thể thêm mỗi tháng");
    expect(seo).toContain("giày chạy bộ");
  });
  it("chưa có dữ liệu: lời mời tải báo cáo đúng loại", () => {
    expect(renderToStaticMarkup(<InsightsBody vertical="ad" data={{ reports: [] }} />)).toContain("Tải báo cáo quảng cáo");
    expect(renderToStaticMarkup(<InsightsBody vertical="digital" data={{ reports: [] }} />)).toContain("Tải báo cáo website");
  });
});
