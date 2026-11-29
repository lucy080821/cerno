import { Template } from "@dashboard/schema";
import { SRC, LAYOUT, at, canvas, chart, isoDay, kpi, sum, titleText } from "./builders";

/** Mẫu "SEO (Search Console)" cho vertical `digital`: bảng Hiệu suất xuất từ Google Search Console. Dữ liệu mẫu tất định, KHÔNG phải số liệu thật. */
const QUERIES = ["dashboard bán hàng", "phần mềm báo cáo", "báo cáo lãi lỗ shopee", "cách tính giá vốn", "mẫu báo cáo excel", "quản lý đơn hàng", "tối ưu quảng cáo", "phân tích doanh thu"];
const PAGES = ["/", "/blog/bao-cao-lai-lo", "/blog/gia-von", "/bang-gia", "/mau-bao-cao", "/blog/quang-cao"];

function sampleRows() {
  const rows = [];
  // 160 dòng: 20 mốc cách nhau 3 ngày (~2 tháng, để KPI so được với tháng trước) × 8 từ khóa.
  for (let i = 0; i < 160; i++) {
    const day = Math.floor(i / 8);
    const q = i % 8;
    const wave = 1 + (((day * 7 + i) % 10) - 5) / 18;
    const impressions = Math.round((260 - q * 24) * 6 * wave * (1 + day / 50));
    const position = 3 + q * 1.7 + (((i * 3) % 7) - 3) / 6;
    const ctr = Math.max(0.005, 0.22 - q * 0.024 - (position - 3) * 0.004);
    rows.push({
      ngay: isoDay("2026-09-01", day * 3),
      truy_van: QUERIES[q],
      trang: PAGES[(q + day) % PAGES.length],
      nhap_chuot: Math.max(1, Math.round(impressions * ctr)),
      hien_thi: impressions,
      vi_tri: Math.round(position * 10) / 10,
    });
  }
  return rows;
}

export const SEO_SEARCH_CONSOLE: Template = Template.parse({
  id: "seo-search-console",
  version: 1,
  industry: "Website và SEO",
  name: "SEO (Google Search Console)",
  description: "Lượt nhấp, lượt hiển thị, CTR và vị trí trung bình theo từ khóa, theo trang và theo tuần, từ báo cáo Hiệu suất của Search Console.",
  slots: [
    { key: "ngay", label: "Ngày", type: "date", required: true,
      synonyms: ["date", "day", "ngày báo cáo"] },
    { key: "truy_van", label: "Từ khóa", type: "string", required: false,
      synonyms: ["truy vấn", "truy vấn hàng đầu", "từ khóa hàng đầu", "queries", "query", "top queries", "keyword"] },
    { key: "trang", label: "Trang", type: "string", required: false,
      synonyms: ["trang hàng đầu", "url", "pages", "page", "top pages"] },
    { key: "nhap_chuot", label: "Lượt nhấp", type: "number", required: true,
      synonyms: ["số lượt nhấp", "clicks"] },
    { key: "hien_thi", label: "Lượt hiển thị", type: "number", required: true,
      synonyms: ["số lượt hiển thị", "impressions"] },
    { key: "vi_tri", label: "Vị trí trung bình", type: "number", required: false,
      synonyms: ["vị trí", "position", "average position", "avg. position"] },
  ],
  doc: {
    schemaVersion: 1,
    id: "tpl-seo-search-console",
    name: "SEO (Google Search Console)",
    canvas,
    sources: [{ id: SRC, type: "sample", name: "Số liệu Search Console", columns: [{ name: "ngay", type: "date" }] }],
    pages: [{ id: "p1", name: "Tổng quan" }],
    calculatedFields: [
      { id: "cf-ctr", sourceId: SRC, name: "CTR (%)", expression: "SUM([nhap_chuot]) / SUM([hien_thi]) * 100" },
    ],
    filters: [
      { id: "f-ngay", sourceId: SRC, column: "ngay", control: "date_range", label: "Thời gian" },
      { id: "f-tv", sourceId: SRC, column: "truy_van", control: "dropdown", label: "Từ khóa" },
    ],
    widgets: [
      titleText("SEO (Google Search Console)"),
      kpi("w-k-nc", 0, "Lượt nhấp", sum("nhap_chuot"), { dateColumn: "ngay" }),
      kpi("w-k-ht", 1, "Lượt hiển thị", sum("hien_thi"), { dateColumn: "ngay" }),
      kpi("w-k-ctr", 2, "CTR (%)", { column: "CTR (%)", aggregation: "sum" }, { dateColumn: "ngay" }),
      kpi("w-k-vt", 3, "Vị trí trung bình", { column: "vi_tri", aggregation: "avg" }, { dateColumn: "ngay", goodWhen: "down" }),
      chart("w-line", ...at(LAYOUT.wide), "line", "Lượt nhấp và hiển thị theo tuần",
        [{ column: "ngay", grain: "week" }], [sum("nhap_chuot"), sum("hien_thi")]),
      chart("w-wd", ...at(LAYOUT.side), "bar", "Lượt nhấp theo ngày trong tuần",
        [{ column: "ngay", grain: "weekday" }], [sum("nhap_chuot")]),
      chart("w-tv", ...at(LAYOUT.a), "hbar", "Từ khóa nhiều lượt nhấp",
        [{ column: "truy_van" }], [sum("nhap_chuot")]),
      chart("w-trang", ...at(LAYOUT.b), "hbar", "Trang nhiều lượt nhấp",
        [{ column: "trang" }], [sum("nhap_chuot")]),
      chart("w-table", ...at(LAYOUT.c), "table", "Hiệu quả từng từ khóa",
        [{ column: "truy_van" }], [sum("nhap_chuot"), sum("hien_thi"), { column: "CTR (%)", aggregation: "sum" }, { column: "vi_tri", aggregation: "avg" }]),
    ],
  },
  sampleRows: sampleRows(),
});
