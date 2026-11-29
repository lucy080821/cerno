import { Template } from "@dashboard/schema";
import { SRC, LAYOUT, at, canvas, chart, isoDay, kpi, sum, titleText } from "./builders";

/** Mẫu "Website (GA4)" cho vertical `digital`: số liệu xuất từ Google Analytics 4. Dữ liệu mẫu tất định, KHÔNG phải số liệu thật. */
const SOURCES = ["Organic Search", "Direct", "Social", "Email", "Paid Search"] as const;
const PAGES = ["/", "/san-pham", "/bang-gia", "/blog/huong-dan", "/lien-he", "/gio-hang"];
const WEIGHT = { "Organic Search": 11, Direct: 7, Social: 5, Email: 3, "Paid Search": 6 } as const;
const BOUNCE = { "Organic Search": 46, Direct: 38, Social: 61, Email: 33, "Paid Search": 52 } as const;
const CVR = { "Organic Search": 0.021, Direct: 0.034, Social: 0.009, Email: 0.052, "Paid Search": 0.028 } as const;

function sampleRows() {
  const rows = [];
  // 150 dòng: 30 mốc cách nhau 2 ngày (~2 tháng, để KPI so được với tháng trước) × 5 nguồn.
  for (let i = 0; i < 150; i++) {
    const day = Math.floor(i / 5);
    const src = SOURCES[i % 5];
    const wave = 1 + (((day * 3 + i) % 9) - 4) / 16;
    const sessions = Math.round(WEIGHT[src] * 40 * wave * (1 + day / 60));
    rows.push({
      ngay: isoDay("2026-09-01", day * 2),
      nguon: src,
      trang: PAGES[(i * 7 + day) % PAGES.length],
      luot_truy_cap: sessions,
      nguoi_dung: Math.round(sessions * 0.78),
      luot_xem_trang: Math.round(sessions * (1.8 + ((i * 3) % 6) / 10)),
      ty_le_thoat: BOUNCE[src] + ((i * 5) % 9) - 4,
      chuyen_doi: Math.max(1, Math.round(sessions * CVR[src])),
      doanh_thu: Math.round(sessions * CVR[src] * (420_000 + ((i * 13) % 7) * 30_000)),
    });
  }
  return rows;
}

export const WEBSITE_GA4: Template = Template.parse({
  id: "website-ga4",
  version: 1,
  industry: "Website và SEO",
  name: "Website (Google Analytics 4)",
  description: "Lượt truy cập, người dùng, tỷ lệ thoát và chuyển đổi theo nguồn truy cập và theo trang, từ báo cáo xuất của GA4.",
  slots: [
    { key: "ngay", label: "Ngày", type: "date", required: true,
      synonyms: ["date", "day", "ngày báo cáo"] },
    { key: "nguon", label: "Nguồn truy cập", type: "string", required: false,
      synonyms: ["nhóm kênh mặc định", "kênh", "nguồn / phương tiện", "nguồn", "default channel group", "source / medium", "session default channel group", "channel"] },
    { key: "trang", label: "Trang", type: "string", required: false,
      synonyms: ["đường dẫn trang", "đường dẫn trang và lớp màn hình", "page path", "page path and screen class", "landing page", "page", "url"] },
    { key: "luot_truy_cap", label: "Lượt truy cập", type: "number", required: true,
      synonyms: ["phiên", "số phiên", "sessions", "session"] },
    { key: "nguoi_dung", label: "Người dùng", type: "number", required: false,
      synonyms: ["người dùng đang hoạt động", "tổng số người dùng", "users", "active users", "total users"] },
    { key: "luot_xem_trang", label: "Lượt xem trang", type: "number", required: false,
      synonyms: ["lượt xem", "views", "pageviews", "page views"] },
    { key: "ty_le_thoat", label: "Tỷ lệ thoát (%)", type: "number", required: false,
      synonyms: ["tỷ lệ thoát", "bounce rate"] },
    { key: "chuyen_doi", label: "Chuyển đổi", type: "number", required: false,
      synonyms: ["sự kiện chính", "lượt chuyển đổi", "conversions", "key events"] },
    { key: "doanh_thu", label: "Doanh thu", type: "number", required: false,
      synonyms: ["tổng doanh thu", "revenue", "total revenue", "purchase revenue"] },
  ],
  doc: {
    schemaVersion: 1,
    id: "tpl-website-ga4",
    name: "Website (Google Analytics 4)",
    canvas,
    sources: [{ id: SRC, type: "sample", name: "Số liệu website", columns: [{ name: "ngay", type: "date" }] }],
    pages: [{ id: "p1", name: "Tổng quan" }],
    calculatedFields: [
      { id: "cf-cvr", sourceId: SRC, name: "Tỷ lệ chuyển đổi (%)", expression: "SUM([chuyen_doi]) / SUM([luot_truy_cap]) * 100" },
    ],
    filters: [
      { id: "f-ngay", sourceId: SRC, column: "ngay", control: "date_range", label: "Thời gian" },
      { id: "f-nguon", sourceId: SRC, column: "nguon", control: "dropdown", label: "Nguồn truy cập" },
    ],
    widgets: [
      titleText("Website (Google Analytics 4)"),
      kpi("w-k-lt", 0, "Lượt truy cập", sum("luot_truy_cap"), { dateColumn: "ngay" }),
      kpi("w-k-nd", 1, "Người dùng", sum("nguoi_dung"), { dateColumn: "ngay" }),
      kpi("w-k-tt", 2, "Tỷ lệ thoát trung bình (%)", { column: "ty_le_thoat", aggregation: "avg" }),
      kpi("w-k-cd", 3, "Chuyển đổi", sum("chuyen_doi"), { dateColumn: "ngay" }),
      chart("w-line", ...at(LAYOUT.wide), "line", "Lượt truy cập theo tuần và nguồn",
        [{ column: "ngay", grain: "week" }, { column: "nguon" }], [sum("luot_truy_cap")]),
      chart("w-pie", ...at(LAYOUT.side), "pie", "Lượt truy cập theo nguồn",
        [{ column: "nguon" }], [sum("luot_truy_cap")]),
      chart("w-cd", ...at(LAYOUT.a), "bar", "Chuyển đổi theo nguồn",
        [{ column: "nguon" }], [sum("chuyen_doi")]),
      chart("w-trang", ...at(LAYOUT.b), "hbar", "Lượt truy cập theo trang",
        [{ column: "trang" }], [sum("luot_truy_cap")]),
      chart("w-table", ...at(LAYOUT.c), "table", "Hiệu quả theo nguồn",
        [{ column: "nguon" }], [sum("luot_truy_cap"), { column: "ty_le_thoat", aggregation: "avg" }, { column: "Tỷ lệ chuyển đổi (%)", aggregation: "sum" }]),
    ],
  },
  sampleRows: sampleRows(),
});
