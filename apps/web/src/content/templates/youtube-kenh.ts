import { Template } from "@dashboard/schema";
import { SRC, LAYOUT, at, canvas, chart, isoDay, kpi, countDistinct, sum, titleText } from "./builders";

/**
 * Mẫu "Kênh YouTube" cho vertical `social`. Tên cột khớp với số liệu công khai Cerno lấy được từ YouTube Data API
 * (lib/youtube/columns.ts) và với bảng video xuất từ YouTube Studio. Dữ liệu mẫu tất định, KHÔNG phải số liệu thật.
 */
const TOPICS = ["Review", "Hướng dẫn", "Vlog", "Mẹo hay", "So sánh", "Hỏi đáp"];

function sampleRows() {
  const rows = [];
  // 40 video trải ~13 tháng.
  for (let i = 0; i < 40; i++) {
    const views = 1_200 + ((i * 7919) % 53) * 1_050 + (i % 7 === 0 ? 38_000 : 0);
    const duration = 180 + ((i * 97) % 14) * 60;
    rows.push({
      tieu_de: `${TOPICS[i % TOPICS.length]} #${i + 1}`,
      ngay_dang: isoDay("2025-10-05", i * 10),
      luot_xem: views,
      luot_thich: Math.round(views * (0.03 + ((i * 3) % 7) / 200)),
      binh_luan: Math.round(views * (0.002 + ((i * 5) % 6) / 1500)),
      thoi_luong: duration,
      nguoi_dang_ky_moi: Math.round(views * (0.004 + ((i * 2) % 5) / 900)),
    });
  }
  return rows;
}

export const YOUTUBE_KENH: Template = Template.parse({
  id: "youtube-kenh",
  version: 1,
  industry: "Mạng xã hội",
  name: "Kênh YouTube",
  description: "Lượt xem, lượt thích, bình luận và tỷ lệ tương tác của từng video, theo tháng đăng. Dùng được với số liệu công khai của kênh hoặc bảng video từ YouTube Studio.",
  slots: [
    { key: "tieu_de", label: "Tiêu đề video", type: "string", required: true,
      synonyms: ["tiêu đề", "tên video", "video", "video title", "title"] },
    { key: "ngay_dang", label: "Ngày đăng", type: "date", required: true,
      synonyms: ["ngày xuất bản", "thời gian đăng", "ngày đăng video", "video publish time", "publish date", "published at", "published"] },
    { key: "luot_xem", label: "Lượt xem", type: "number", required: true,
      synonyms: ["số lượt xem", "views", "view count"] },
    { key: "luot_thich", label: "Lượt thích", type: "number", required: false,
      synonyms: ["số lượt thích", "likes", "like count"] },
    { key: "binh_luan", label: "Bình luận", type: "number", required: false,
      synonyms: ["số bình luận", "lượt bình luận", "comments", "comment count"] },
    { key: "thoi_luong", label: "Thời lượng (giây)", type: "number", required: false,
      synonyms: ["thời lượng", "độ dài video", "duration", "length"] },
    { key: "nguoi_dang_ky_moi", label: "Người đăng ký mới", type: "number", required: false,
      synonyms: ["người đăng ký", "lượt đăng ký", "subscribers", "subscribers gained"] },
  ],
  doc: {
    schemaVersion: 1,
    id: "tpl-youtube-kenh",
    name: "Kênh YouTube",
    canvas,
    sources: [{ id: SRC, type: "sample", name: "Video YouTube", columns: [{ name: "ngay_dang", type: "date" }] }],
    pages: [{ id: "p1", name: "Tổng quan" }],
    calculatedFields: [
      { id: "cf-er", sourceId: SRC, name: "Tỷ lệ tương tác (%)", expression: "(SUM([luot_thich]) + SUM([binh_luan])) / SUM([luot_xem]) * 100" },
    ],
    filters: [
      { id: "f-ngay", sourceId: SRC, column: "ngay_dang", control: "date_range", label: "Ngày đăng" },
    ],
    widgets: [
      titleText("Kênh YouTube"),
      kpi("w-k-sv", 0, "Số video", countDistinct("tieu_de")),
      kpi("w-k-lx", 1, "Tổng lượt xem", sum("luot_xem")),
      kpi("w-k-er", 2, "Tỷ lệ tương tác (%)", { column: "Tỷ lệ tương tác (%)", aggregation: "sum" }),
      kpi("w-k-lt", 3, "Tổng lượt thích", sum("luot_thich")),
      chart("w-line", ...at(LAYOUT.wide), "line", "Lượt xem theo tháng đăng",
        [{ column: "ngay_dang", grain: "month" }], [sum("luot_xem")]),
      chart("w-eng", ...at(LAYOUT.side), "bar", "Thích và bình luận theo quý",
        [{ column: "ngay_dang", grain: "quarter" }], [sum("luot_thich"), sum("binh_luan")]),
      chart("w-table", ...at(LAYOUT.a), "table", "Hiệu quả từng video",
        [{ column: "tieu_de" }], [sum("luot_xem"), sum("luot_thich"), sum("binh_luan"), { column: "Tỷ lệ tương tác (%)", aggregation: "sum" }]),
      chart("w-scatter", ...at(LAYOUT.b), "scatter", "Thời lượng và lượt xem",
        [{ column: "tieu_de" }], [{ column: "thoi_luong", aggregation: "avg" }, sum("luot_xem")]),
      chart("w-year", ...at(LAYOUT.c), "bar", "Lượt xem theo năm đăng",
        [{ column: "ngay_dang", grain: "year" }], [sum("luot_xem")]),
    ],
  },
  sampleRows: sampleRows(),
});
