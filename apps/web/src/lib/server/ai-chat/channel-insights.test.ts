import { describe, expect, it } from "vitest";
import { insightText } from "@/components/vertical/insight-text";
import { analyzeAds, analyzeSeo, analyzeSocialDaily, analyzeVideos, analyzeWeb } from "@/lib/verticals/insights";
import { adCtx, adRows, dailyRows, qctx, sctx, seoRows, vctx, videoRows, wctx, webRows } from "@/lib/verticals/insights/fixtures";
import { buildSystemPrompt } from "./prompt";
import type { SourceInfo } from "./sources";
import { runTool, toolDefs, type ToolDeps } from "./tools";

const ytCols = [
  { name: "Tiêu đề video", type: "string" }, { name: "Ngày đăng", type: "date" }, { name: "Lượt xem", type: "number" },
  { name: "Lượt thích", type: "number" }, { name: "Bình luận", type: "number" }, { name: "Thời lượng (giây)", type: "number" },
];
const mk = (alias: string, name: string, columns: SourceInfo["columns"], kind: SourceInfo["kind"] = "sheet"): SourceInfo => ({ alias, id: `${alias}-id`, name, kind, columns, rowCount: 10, syncedAt: null, workspaceId: "w" });
const yt = mk("s1", "Kênh YouTube", ytCols);
const plain = mk("s2", "Sổ tay", [{ name: "A", type: "string" }, { name: "B", type: "number" }]);
const orders = mk("s3", "Đơn hàng đa kênh", [{ name: "Kênh", type: "string" }], "orders");

const ytReport = analyzeVideos(vctx(videoRows()));
const dailyReport = analyzeSocialDaily(sctx(dailyRows()));
const deps: ToolDeps = {
  query: async () => { throw new Error("không dùng"); },
  insights: async (s) => (s.alias === "s1" ? ytReport : s.alias === "s4" ? dailyReport : null),
};
const names = (defs: ReturnType<typeof toolDefs>) => defs.map((d) => d.function.name);

describe("channel_insights: có khi nào", () => {
  it("chỉ gửi cho subdomain social và khi có nguồn mà engine nhận ra", () => {
    expect(names(toolDefs([yt], { insights: true }))).toContain("channel_insights");
    expect(names(toolDefs([yt]))).not.toContain("channel_insights"); // không phải social
    expect(names(toolDefs([plain], { insights: true }))).not.toContain("channel_insights"); // nguồn không nhận ra
    expect(names(toolDefs([orders], { insights: true }))).not.toContain("channel_insights"); // nguồn đơn hàng
  });
  it("lời nhắc của social nhắc AI gọi công cụ trước và nói nhận định là tương quan", () => {
    const p = buildSystemPrompt({ sources: [yt], lang: "vi", vertical: "social" });
    expect(p).toContain("channel_insights");
    expect(p).toContain("tương quan");
    expect(buildSystemPrompt({ sources: [yt], lang: "vi", vertical: "ecom" })).not.toContain("channel_insights");
  });
});

describe("channel_insights: kết quả", () => {
  it("trả đúng các nhận định và thẻ số liệu như trang hiện, cùng câu chữ", async () => {
    const r = await runTool("channel_insights", JSON.stringify({ source: "s1" }), [yt], deps);
    expect(r.ok).toBe(true);
    const j = JSON.parse(r.content);
    expect(j.source).toBe("s1");
    expect(j.findings.length).toBeGreaterThan(0);
    // Nhận định đầu tiên khớp từng chữ với câu chữ trên trang (cùng insightText).
    const first = ytReport.insights[0]!;
    expect(j.findings[0].title).toBe(insightText(first).title);
    expect(j.findings[0].detail).toBe(insightText(first).detail.join(" "));
    expect(j.findings[0].suggested_test).toBe(insightText(first).tryIt);
    expect(j.metrics.map((m: { name: string }) => m.name)).toContain("Số video");
    expect(j.tables.some((t: { name: string }) => t.name === "video_noi_bat")).toBe(true);
    expect(j.reading_notes).toContain("TƯƠNG QUAN");
    expect(r.content).not.toMatch(/undefined|NaN/);
  });
  it("số liệu theo ngày: có bảng từng nền tảng và ghi chú dữ liệu ngắn khi thiếu cột", async () => {
    const s4 = mk("s4", "FB + TikTok", []);
    const j = JSON.parse((await runTool("channel_insights", JSON.stringify({ source: "s4" }), [s4], deps)).content);
    const t = j.tables.find((x: { name: string }) => x.name === "tung_nen_tang");
    expect(t.platforms.map((p: { platform: string }) => p.platform).sort()).toEqual(["Facebook", "TikTok"]);
    expect(j.kind).toContain("theo ngày");
  });
  it("nguồn không nhận ra, thiếu deps hay tên nguồn sai đều trả LỖI để AI tự sửa, không ném", async () => {
    const bad = await runTool("channel_insights", JSON.stringify({ source: "s2" }), [yt, plain], deps);
    expect(bad.ok).toBe(false);
    expect(bad.content).toMatch(/^LỖI/);
    expect(bad.content).toContain("query_data");
    expect((await runTool("channel_insights", JSON.stringify({ source: "zz" }), [yt], deps)).content).toMatch(/^LỖI/);
    expect((await runTool("channel_insights", JSON.stringify({ source: "s1" }), [yt], { query: deps.query })).content).toMatch(/^LỖI/);
    expect((await runTool("channel_insights", "{}", [yt], deps)).ok).toBe(false);
  });
  it("giới hạn kích thước: tối đa 14 nhận định và nội dung gọn", async () => {
    const r = await runTool("channel_insights", JSON.stringify({ source: "s1" }), [yt], deps);
    expect(JSON.parse(r.content).findings.length).toBeLessThanOrEqual(14);
    expect(r.content.length).toBeLessThan(7000);
  });
});

const adCols = [
  { name: "Ngày", type: "date" }, { name: "Nền tảng", type: "string" }, { name: "Chiến dịch", type: "string" }, { name: "Chi phí", type: "number" },
  { name: "Lượt hiển thị", type: "number" }, { name: "Lượt nhấp", type: "number" }, { name: "Lượt chuyển đổi", type: "number" }, { name: "Doanh thu từ quảng cáo", type: "number" },
];
const gscCols = [
  { name: "Ngày", type: "date" }, { name: "Từ khóa", type: "string" }, { name: "Lượt nhấp", type: "number" }, { name: "Lượt hiển thị", type: "number" }, { name: "Vị trí trung bình", type: "number" },
];
const ga4Cols = [
  { name: "Ngày", type: "date" }, { name: "Nguồn truy cập", type: "string" }, { name: "Trang", type: "string" }, { name: "Lượt truy cập", type: "number" },
  { name: "Tỷ lệ thoát (%)", type: "number" }, { name: "Chuyển đổi", type: "number" },
];
const adSrc = mk("s5", "Báo cáo Ads", adCols);
const gscSrc = mk("s6", "Search Console", gscCols);
const ga4Src = mk("s7", "GA4", ga4Cols);
const adReport = analyzeAds(adCtx(adRows()));
const seoReport = analyzeSeo(qctx(seoRows()));
const webReport = analyzeWeb(wctx(webRows()));
const moneyDeps = (vertical: "ad" | "digital"): ToolDeps => ({
  query: async () => { throw new Error("không dùng"); },
  vertical,
  insights: async (s, v) => { expect(v).toBe(vertical); return s.alias === "s5" ? adReport : s.alias === "s6" ? seoReport : s.alias === "s7" ? webReport : null; },
});

describe("channel_insights cho ad và digital", () => {
  it("gửi công cụ đúng subdomain, mô tả riêng, chỉ khi có nguồn engine nhận ra", () => {
    const ad = toolDefs([adSrc], { insights: "ad" }).find((d) => d.function.name === "channel_insights");
    expect(ad?.function.description).toContain("CHI TIÊU QUẢNG CÁO");
    expect(Object.keys((ad!.function.parameters as { properties: object }).properties)).toEqual(["source", "budget", "days"]);
    const dg = toolDefs([gscSrc, ga4Src], { insights: "digital" }).find((d) => d.function.name === "channel_insights");
    expect(dg?.function.description).toContain("WEBSITE VÀ SEO");
    expect(Object.keys((dg!.function.parameters as { properties: object }).properties)).toEqual(["source"]);
    expect(names(toolDefs([plain], { insights: "digital" }))).not.toContain("channel_insights");
    expect(names(toolDefs([adSrc], { insights: "ad" }))).toContain("channel_insights");
    expect(names(toolDefs([plain], { insights: "ad" }))).not.toContain("channel_insights");
    expect(names(toolDefs([adSrc], { insights: "ecom" }))).not.toContain("channel_insights");
    expect(names(toolDefs([adSrc]))).not.toContain("channel_insights");
  });
  it("lời nhắc của ad nhắc gọi công cụ trước và cách ướm theo ngân sách; digital nhắc tương quan", () => {
    const ad = buildSystemPrompt({ sources: [adSrc], lang: "vi", vertical: "ad" });
    expect(ad).toContain("channel_insights");
    expect(ad).toContain("budget");
    expect(ad).toContain("KHOẢNG");
    const dg = buildSystemPrompt({ sources: [gscSrc], lang: "vi", vertical: "digital" });
    expect(dg).toContain("channel_insights");
    expect(dg).toContain("tương quan");
  });
  it("ad: trả nhận định tiền thất thoát, bảng chiến dịch và mô hình ngân sách", async () => {
    const r = await runTool("channel_insights", JSON.stringify({ source: "s5" }), [adSrc], moneyDeps("ad"));
    expect(r.ok).toBe(true);
    const j = JSON.parse(r.content);
    expect(j.kind).toContain("quảng cáo");
    expect(j.findings[0].title).toBe(insightText(adReport.insights[0]!).title);
    expect(j.metrics.map((m: { name: string }) => m.name)).toContain("Chi phí quảng cáo");
    expect(j.tables.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(["tung_chien_dich", "mo_hinh_uoc_luong_ngan_sach"]));
    expect(j.budget_estimate).toBeUndefined();
    expect(j.reading_notes).toContain("ƯỚC TÍNH");
    expect(r.content).not.toMatch(/undefined|NaN|Infinity/);
  });
  it("ad: có bảng dồn hay rải ngân sách và vẫn vừa giới hạn kể cả khi kèm ước tính theo ngân sách", async () => {
    const r = await runTool("channel_insights", JSON.stringify({ source: "s5", budget: 30_000_000, days: 30 }), [adSrc], moneyDeps("ad"));
    expect(r.content.length).toBeLessThan(9000);
    const j = JSON.parse(r.content);
    const t = j.tables.find((x: { name: string }) => x.name === "don_hay_rai_ngan_sach");
    expect(t).toBeDefined();
    expect(t.campaigns.length).toBeGreaterThan(0);
    expect(r.content).not.toMatch(/undefined|NaN|Infinity/);
  });
  it("ad: có budget thì trả KHOẢNG thấp–cao và mức tin cậy cho từng phạm vi; ngân sách gấp đôi thì kém chắc chắn", async () => {
    const usual = (await runTool("channel_insights", JSON.stringify({ source: "s5", budget: 30_000_000, days: 30 }), [adSrc], moneyDeps("ad")));
    const j = JSON.parse(usual.content);
    const all = j.budget_estimate.scopes[0];
    expect(all.scope).toBe("toàn bộ quảng cáo");
    expect(all.low).toBeLessThan(all.expected);
    expect(all.expected).toBeLessThan(all.high);
    expect(["khá chắc", "tương đối", "kém chắc chắn"]).toContain(all.confidence);
    expect(j.budget_estimate.caveat).toContain("KHOẢNG");
    const big = JSON.parse((await runTool("channel_insights", JSON.stringify({ source: "s5", budget: 90_000_000, days: 30 }), [adSrc], moneyDeps("ad"))).content).budget_estimate.scopes[0];
    expect(big.above_ever_spent_per_day).toBe(true);
    expect(big.confidence).toBe("kém chắc chắn");
    expect(big.return_per_dong).toBeLessThan(all.return_per_dong);
  });
  it("ad: budget sai (âm, quá lớn) bị từ chối; thiếu dữ liệu để ước tính thì nói rõ thay vì bịa", async () => {
    expect((await runTool("channel_insights", JSON.stringify({ source: "s5", budget: -5 }), [adSrc], moneyDeps("ad"))).ok).toBe(false);
    expect((await runTool("channel_insights", JSON.stringify({ source: "s5", budget: 1e15 }), [adSrc], moneyDeps("ad"))).ok).toBe(false);
    const short = analyzeAds(adCtx(adRows(10)));
    const r = await runTool("channel_insights", JSON.stringify({ source: "s5", budget: 5_000_000 }), [adSrc], { ...moneyDeps("ad"), insights: async () => short });
    expect(JSON.parse(r.content).budget_estimate.error).toContain("14 ngày");
  });
  it("digital: Search Console và GA4 trả bảng từ khoá, nguồn, trang và nhận định có số lượt có thể thêm", async () => {
    const seo = JSON.parse((await runTool("channel_insights", JSON.stringify({ source: "s6" }), [gscSrc], moneyDeps("digital"))).content);
    expect(seo.kind).toContain("Search Console");
    expect(seo.tables.find((t: { name: string }) => t.name === "tu_khoa_tim_kiem").queries[0].query).toBeTruthy();
    expect(seo.findings.some((f: { title: string }) => f.title.includes("lên top 5"))).toBe(true);
    const web = JSON.parse((await runTool("channel_insights", JSON.stringify({ source: "s7" }), [ga4Src], moneyDeps("digital"))).content);
    expect(web.tables.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(["tung_nguon_truy_cap", "cac_trang_nhieu_truy_cap"]));
    expect(web.budget_estimate).toBeUndefined();
  });
  it("nguồn không nhận ra: LỖI nêu đúng loại báo cáo cần có theo subdomain", async () => {
    const bad = await runTool("channel_insights", JSON.stringify({ source: "s2" }), [plain], moneyDeps("ad"));
    expect(bad.content).toMatch(/^LỖI/);
    expect(bad.content).toContain("báo cáo quảng cáo");
    const bad2 = await runTool("channel_insights", JSON.stringify({ source: "s2" }), [plain], moneyDeps("digital"));
    expect(bad2.content).toContain("Search Console");
  });
});
