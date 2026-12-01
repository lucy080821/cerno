import type { Row } from "@dashboard/chart-engine";
import { addDays } from "../todos/helpers";
import type { Ctx } from "../todos/types";
import { weekdayOf } from "./stats";

/** Dữ liệu giả có quy luật cài sẵn, dùng chung cho test engine và test câu chữ. */
export const TODAY = "2026-12-01";

/** Video với quy luật cài sẵn: tiêu đề "Review" ×3 lượt xem, video 10–20 phút ×2 so với 4–10 phút, đăng thứ Bảy nhiều lượt hơn. */
export function videoRows(n = 48): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < n; i++) {
    const date = addDays("2026-10-20", -i * 6);
    const review = i % 4 === 0;
    const long = i % 3 === 0;
    const views = Math.round((4000 + ((i * 37) % 11) * 100) * (review ? 3 : 1) * (long ? 2 : 1));
    rows.push({ T: `${review ? "Review" : "Mẹo"} số ${i + 1}`, D: date, V: views, L: Math.round(views * 0.04), C: Math.round(views * 0.004), S: long ? 900 : 420 });
  }
  return rows;
}
export const vctx = (rows: Row[], today = TODAY): Ctx => ({ vertical: "social", rows, col: { tieu_de: "T", ngay_dang: "D", luot_xem: "V", luot_thich: "L", binh_luan: "C", thoi_luong: "S" }, labels: {}, dataMax: today, today });

/** Số liệu theo ngày cho hai nền tảng: Facebook tiếp cận cao nhưng tương tác thấp, TikTok tiếp cận thấp tương tác cao; thứ Sáu tiếp cận cao; ngày 2026-11-10 tăng vọt. */
export function dailyRows(days = 90): Row[] {
  const rows: Row[] = [];
  const start = addDays(TODAY, -(days - 1));
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const wd = weekdayOf(d);
    const boost = wd === 4 ? 1.6 : 1;
    const spike = d === "2026-11-10" ? 12 : 1;
    const growth = 1 + i / days; // tăng dần
    rows.push({ N: d, P: "Facebook", F: 5, R: Math.round(3000 * boost * growth * spike), E: Math.round(3000 * boost * growth * 0.02), B: wd === 0 || wd === 2 || wd === 4 ? 3 : 0 });
    rows.push({ N: d, P: "TikTok", F: 20, R: Math.round(1500 * boost * growth), E: Math.round(1500 * boost * growth * 0.09), B: wd === 2 ? 1 : 0 });
  }
  return rows;
}
export const sctx = (rows: Row[], dataMax = TODAY): Ctx => ({ vertical: "social", rows, col: { ngay: "N", nen_tang: "P", nguoi_theo_doi_moi: "F", tiep_can: "R", tuong_tac: "E", bai_viet: "B" }, labels: {}, dataMax, today: TODAY });

