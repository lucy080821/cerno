import { Template } from "@dashboard/schema";
import { SRC, LAYOUT, at, canvas, chart, isoDay, kpi, sum, titleText } from "./builders";

/** Mẫu "Mạng xã hội" cho vertical `social`: Facebook, TikTok, Instagram, YouTube theo ngày. Dữ liệu mẫu tất định, KHÔNG phải số liệu thật. */
const PLATFORMS = ["Facebook", "TikTok", "Instagram", "YouTube"] as const;
const BASE = { Facebook: 5200, TikTok: 9800, Instagram: 3900, YouTube: 2600 } as const;

function sampleRows() {
  const rows = [];
  // 120 dòng: 30 mốc cách nhau 2 ngày (~2 tháng, để KPI so được với tháng trước) × 4 nền tảng.
  for (let i = 0; i < 120; i++) {
    const day = Math.floor(i / 4);
    const p = PLATFORMS[i % 4];
    const wave = 1 + (((day * 5 + i) % 9) - 4) / 14;
    const reach = Math.round(BASE[p] * wave * (1 + day / 40));
    rows.push({
      ngay: isoDay("2026-09-01", day * 2),
      nen_tang: p,
      nguoi_theo_doi_moi: Math.round((reach / 55) * (0.7 + ((i * 3) % 6) / 8)),
      tiep_can: reach,
      luot_xem: Math.round(reach * (1.3 + ((i * 7) % 5) / 10)),
      tuong_tac: Math.round(reach * (0.035 + ((i * 11) % 8) / 220)),
      bai_viet: 1 + ((i * 5) % 3),
    });
  }
  return rows;
}

export const MANG_XA_HOI: Template = Template.parse({
  id: "mang-xa-hoi",
  version: 1,
  industry: "Mạng xã hội",
  name: "Mạng xã hội",
  description: "Người theo dõi mới, tiếp cận, lượt xem và tương tác của Facebook, TikTok, Instagram, YouTube theo ngày và theo nền tảng.",
  slots: [
    { key: "ngay", label: "Ngày", type: "date", required: true,
      synonyms: ["ngày đăng", "date", "day", "ngày báo cáo", "thời gian"] },
    { key: "nen_tang", label: "Nền tảng", type: "string", required: true,
      synonyms: ["kênh", "mạng xã hội", "platform", "channel", "network"] },
    { key: "nguoi_theo_doi_moi", label: "Người theo dõi mới", type: "number", required: false,
      synonyms: ["lượt theo dõi mới", "follower mới", "người theo dõi tăng thêm", "new followers", "follows", "net followers"] },
    { key: "tiep_can", label: "Lượt tiếp cận", type: "number", required: true,
      synonyms: ["tiếp cận", "người đã tiếp cận", "reach", "accounts reached"] },
    { key: "luot_xem", label: "Lượt xem", type: "number", required: false,
      synonyms: ["lượt hiển thị", "views", "impressions", "video views"] },
    { key: "tuong_tac", label: "Lượt tương tác", type: "number", required: true,
      synonyms: ["tương tác", "lượt thích và bình luận", "engagement", "engagements", "interactions"] },
    { key: "bai_viet", label: "Số bài đăng", type: "number", required: false,
      synonyms: ["bài đăng", "số bài", "posts", "số video"] },
  ],
  doc: {
    schemaVersion: 1,
    id: "tpl-mang-xa-hoi",
    name: "Mạng xã hội",
    canvas,
    sources: [{ id: SRC, type: "sample", name: "Số liệu mạng xã hội", columns: [{ name: "ngay", type: "date" }] }],
    pages: [{ id: "p1", name: "Tổng quan" }],
    calculatedFields: [
      { id: "cf-er", sourceId: SRC, name: "Tỷ lệ tương tác (%)", expression: "SUM([tuong_tac]) / SUM([tiep_can]) * 100" },
    ],
    filters: [
      { id: "f-ngay", sourceId: SRC, column: "ngay", control: "date_range", label: "Thời gian" },
      { id: "f-np", sourceId: SRC, column: "nen_tang", control: "dropdown", label: "Nền tảng" },
    ],
    widgets: [
      titleText("Mạng xã hội"),
      kpi("w-k-fl", 0, "Người theo dõi mới", sum("nguoi_theo_doi_moi"), { dateColumn: "ngay" }),
      kpi("w-k-rc", 1, "Lượt tiếp cận", sum("tiep_can"), { dateColumn: "ngay" }),
      kpi("w-k-tt", 2, "Lượt tương tác", sum("tuong_tac"), { dateColumn: "ngay" }),
      kpi("w-k-er", 3, "Tỷ lệ tương tác (%)", { column: "Tỷ lệ tương tác (%)", aggregation: "sum" }, { dateColumn: "ngay" }),
      chart("w-line", ...at(LAYOUT.wide), "line", "Tiếp cận theo tuần và nền tảng",
        [{ column: "ngay", grain: "week" }, { column: "nen_tang" }], [sum("tiep_can")]),
      chart("w-pie", ...at(LAYOUT.side), "pie", "Tương tác theo nền tảng",
        [{ column: "nen_tang" }], [sum("tuong_tac")]),
      chart("w-fl", ...at(LAYOUT.a), "bar", "Người theo dõi mới theo nền tảng",
        [{ column: "nen_tang" }], [sum("nguoi_theo_doi_moi")]),
      chart("w-er", ...at(LAYOUT.b), "hbar", "Tỷ lệ tương tác theo nền tảng (%)",
        [{ column: "nen_tang" }], [{ column: "Tỷ lệ tương tác (%)", aggregation: "sum" }]),
      chart("w-table", ...at(LAYOUT.c), "table", "Hiệu quả theo nền tảng",
        [{ column: "nen_tang" }], [sum("bai_viet"), sum("tiep_can"), sum("tuong_tac")]),
    ],
  },
  sampleRows: sampleRows(),
});
