import { Template } from "@dashboard/schema";
import { SRC, LAYOUT, at, canvas, chart, isoDay, kpi, sum, titleText } from "./builders";

/**
 * Mẫu "Quảng cáo đa nền tảng" cho vertical `ad`: báo cáo xuất từ Meta, Google Ads, TikTok Ads, Shopee Ads gộp một bảng.
 * Dữ liệu mẫu tất định, KHÔNG phải số liệu thật.
 */
const PLATFORMS = ["Meta", "Google", "TikTok", "Shopee"] as const;
const CAMPAIGNS: Record<(typeof PLATFORMS)[number], string[]> = {
  Meta: ["Khuyến mãi mùa hè", "Remarketing giỏ hàng"],
  Google: ["Tìm kiếm thương hiệu", "Shopping sản phẩm"],
  TikTok: ["Video ra mắt", "Spark Ads KOC"],
  Shopee: ["Quảng cáo tìm kiếm", "Quảng cáo khám phá"],
};
const PLATFORM_CPM = { Meta: 62_000, Google: 95_000, TikTok: 48_000, Shopee: 70_000 } as const;
const PLATFORM_CTR = { Meta: 0.014, Google: 0.032, TikTok: 0.011, Shopee: 0.021 } as const;
const PLATFORM_CVR = { Meta: 0.032, Google: 0.045, TikTok: 0.02, Shopee: 0.06 } as const;

function sampleRows() {
  const rows = [];
  // 120 dòng: 30 mốc cách nhau 2 ngày (~2 tháng, để KPI so được với tháng trước) × 4 nền tảng, mỗi nền tảng luân phiên 2 chiến dịch.
  for (let i = 0; i < 120; i++) {
    const day = Math.floor(i / 4);
    const p = PLATFORMS[i % 4];
    const wave = 1 + (((day * 7 + i) % 11) - 5) / 20;
    const impressions = Math.round((11_000 + ((i * 1471) % 9) * 2_300) * wave);
    const clicks = Math.round(impressions * PLATFORM_CTR[p] * (0.9 + ((i * 3) % 5) / 25));
    const conversions = Math.max(1, Math.round(clicks * PLATFORM_CVR[p] * (0.85 + ((i * 5) % 7) / 28)));
    rows.push({
      ngay: isoDay("2026-09-01", day * 2),
      nen_tang: p,
      chien_dich: CAMPAIGNS[p][Math.floor(day / 2) % 2],
      chi_phi: Math.round((impressions / 1000) * PLATFORM_CPM[p]),
      hien_thi: impressions,
      nhap_chuot: clicks,
      chuyen_doi: conversions,
      doanh_thu_qc: conversions * (240_000 + ((i * 29) % 8) * 35_000),
    });
  }
  return rows;
}

export const QUANG_CAO_DA_NEN_TANG: Template = Template.parse({
  id: "quang-cao-da-nen-tang",
  version: 1,
  industry: "Quảng cáo",
  name: "Quảng cáo đa nền tảng",
  description: "Gộp báo cáo Meta, Google, TikTok, Shopee Ads: chi phí, CTR, CPA, ROAS theo nền tảng, chiến dịch và theo tuần.",
  slots: [
    { key: "ngay", label: "Ngày", type: "date", required: true,
      synonyms: ["ngày báo cáo", "ngày bắt đầu báo cáo", "bắt đầu báo cáo", "reporting starts", "day", "date", "thời gian"] },
    { key: "nen_tang", label: "Nền tảng", type: "string", required: false,
      synonyms: ["kênh", "kênh quảng cáo", "nguồn quảng cáo", "platform", "channel", "network"] },
    { key: "chien_dich", label: "Chiến dịch", type: "string", required: true,
      synonyms: ["tên chiến dịch", "campaign", "campaign name", "tên quảng cáo"] },
    { key: "chi_phi", label: "Chi phí", type: "number", required: true,
      synonyms: ["số tiền đã chi tiêu", "số tiền đã chi", "chi tiêu", "chi phí quảng cáo", "amount spent", "spend", "cost"] },
    { key: "hien_thi", label: "Lượt hiển thị", type: "number", required: false,
      synonyms: ["hiển thị", "impressions", "impr.", "lượt xem quảng cáo"] },
    { key: "nhap_chuot", label: "Lượt nhấp", type: "number", required: false,
      synonyms: ["lượt click", "nhấp vào liên kết", "lượt nhấp vào liên kết", "clicks", "link clicks"] },
    { key: "chuyen_doi", label: "Lượt chuyển đổi", type: "number", required: false,
      synonyms: ["kết quả", "lượt mua", "đơn hàng", "đơn từ quảng cáo", "đơn hàng từ quảng cáo", "đơn quy cho quảng cáo", "chuyển đổi", "results", "purchases", "conversions", "conv."] },
    { key: "doanh_thu_qc", label: "Doanh thu từ quảng cáo", type: "number", required: false,
      synonyms: ["giá trị chuyển đổi mua hàng", "giá trị chuyển đổi", "gmv", "doanh thu", "purchase conversion value", "conversion value", "conv. value", "revenue"] },
  ],
  doc: {
    schemaVersion: 1,
    id: "tpl-quang-cao-da-nen-tang",
    name: "Quảng cáo đa nền tảng",
    canvas,
    sources: [{ id: SRC, type: "sample", name: "Dữ liệu quảng cáo", columns: [{ name: "ngay", type: "date" }] }],
    pages: [{ id: "p1", name: "Tổng quan" }],
    calculatedFields: [
      { id: "cf-roas", sourceId: SRC, name: "ROAS", expression: "SUM([doanh_thu_qc]) / SUM([chi_phi])" },
      { id: "cf-cpa", sourceId: SRC, name: "CPA", expression: "SUM([chi_phi]) / SUM([chuyen_doi])" },
      { id: "cf-ctr", sourceId: SRC, name: "CTR (%)", expression: "SUM([nhap_chuot]) / SUM([hien_thi]) * 100" },
      { id: "cf-cpm", sourceId: SRC, name: "CPM", expression: "SUM([chi_phi]) / SUM([hien_thi]) * 1000" },
    ],
    filters: [
      { id: "f-ngay", sourceId: SRC, column: "ngay", control: "date_range", label: "Thời gian" },
      { id: "f-np", sourceId: SRC, column: "nen_tang", control: "dropdown", label: "Nền tảng" },
      { id: "f-cd", sourceId: SRC, column: "chien_dich", control: "dropdown", label: "Chiến dịch" },
    ],
    widgets: [
      titleText("Quảng cáo đa nền tảng"),
      kpi("w-k-cp", 0, "Chi phí quảng cáo", sum("chi_phi"), { dateColumn: "ngay", goodWhen: "down" }),
      kpi("w-k-cd", 1, "Lượt chuyển đổi", sum("chuyen_doi"), { dateColumn: "ngay" }),
      kpi("w-k-cpa", 2, "CPA (chi phí / chuyển đổi)", { column: "CPA", aggregation: "sum" }, { dateColumn: "ngay", goodWhen: "down" }),
      kpi("w-k-roas", 3, "ROAS (doanh thu / chi phí)", { column: "ROAS", aggregation: "sum" }, { dateColumn: "ngay" }),
      chart("w-line", ...at(LAYOUT.wide), "line", "Chi phí theo tuần và nền tảng",
        [{ column: "ngay", grain: "week" }, { column: "nen_tang" }], [sum("chi_phi")]),
      chart("w-pie", ...at(LAYOUT.side), "pie", "Chi phí theo nền tảng",
        [{ column: "nen_tang" }], [sum("chi_phi")]),
      chart("w-roas", ...at(LAYOUT.a), "bar", "ROAS theo nền tảng",
        [{ column: "nen_tang" }], [{ column: "ROAS", aggregation: "sum" }]),
      chart("w-ctr", ...at(LAYOUT.b), "hbar", "CTR theo nền tảng (%)",
        [{ column: "nen_tang" }], [{ column: "CTR (%)", aggregation: "sum" }]),
      chart("w-table", ...at(LAYOUT.c), "table", "Hiệu quả theo chiến dịch",
        [{ column: "chien_dich" }], [sum("chi_phi"), sum("chuyen_doi"), { column: "CPA", aggregation: "sum" }, { column: "ROAS", aggregation: "sum" }]),
    ],
  },
  sampleRows: sampleRows(),
});
