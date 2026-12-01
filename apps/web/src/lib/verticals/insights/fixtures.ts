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


// ---------------------------------------------------------------------------------------------------------------------
// Quảng cáo, website, Search Console
// ---------------------------------------------------------------------------------------------------------------------
const wave = (i: number, amp: number) => 1 + amp * Math.sin(i * 1.7);

/**
 * Quảng cáo 90 ngày: "Bán chạy" (Facebook) ROAS ~4, "Kéo khách" (Facebook) ROAS ~2, "Thử nghiệm" (Google) ROAS ~0,4 (lỗ),
 * "Nhận diện" (Google) chi nhiều mà 0 chuyển đổi. Chiến dịch "Kéo khách" CTR tụt mạnh ở 28 ngày cuối (mỏi).
 */
export function adRows(days = 90): Row[] {
  const rows: Row[] = [];
  const start = addDays(TODAY, -(days - 1));
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const k = wave(i, 0.25);
    const late = i >= days - 28;
    const spend = (s: number) => Math.round(s * k);
    const sat = weekdayOf(d) === 5 ? 1.6 : 1; // thứ Bảy thu về nhiều hơn cho cùng số tiền chi
    const add = (P: string, C: string, S: number, roas: number, ctr: number, impr: number, cpa: number) => {
      const spent = spend(S);
      const rev = Math.round(spent * roas * sat);
      rows.push({ N: d, P, C, S: spent, I: impr, K: Math.round(impr * ctr), V: cpa > 0 ? Math.round(spent / cpa) : 0, R: rev });
    };
    add("Facebook", "Bán chạy", 400_000, 4, 0.02, 30_000, 50_000);
    add("Facebook", "Kéo khách", 300_000, 2, late ? 0.008 : 0.02, 30_000, 80_000);
    add("Google", "Thử nghiệm", 200_000, 0.4, 0.012, 20_000, 150_000);
    add("Google", "Nhận diện", 150_000, 0, 0.01, 20_000, 0);
  }
  return rows;
}
export const adCtx = (rows: Row[]): Ctx => ({ vertical: "ad", rows, col: { ngay: "N", nen_tang: "P", chien_dich: "C", chi_phi: "S", hien_thi: "I", nhap_chuot: "K", chuyen_doi: "V", doanh_thu_qc: "R" }, labels: {}, dataMax: TODAY, today: TODAY });

/**
 * Website 90 ngày: "Email" ít truy cập nhưng chuyển đổi gấp ~5 lần trung bình, "Facebook" nhiều truy cập mà gần như không chuyển đổi.
 * Trang "/gia" thoát rất cao. Lượt truy cập 28 ngày cuối tăng mạnh nhưng chuyển đổi không tăng.
 */
export function webRows(days = 90): Row[] {
  const rows: Row[] = [];
  const start = addDays(TODAY, -(days - 1));
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const late = i >= days - 28;
    const boost = (late ? 1.7 : 1) * (weekdayOf(d) === 2 ? 1.5 : 1); // thứ Tư đông khách hơn
    const add = (src: string, page: string, sessions: number, cr: number, bounce: number) => rows.push({ N: d, S: src, G: page, T: Math.round(sessions * boost * wave(i, 0.1)), V: Math.round(sessions * boost * cr * (late ? 0.5 : 1)), B: bounce });
    add("Email", "/", 40, 0.1, 35);
    add("Google", "/", 150, 0.02, 45);
    add("Facebook", "/gia", 150, 0.002, 88);
    add("Trực tiếp", "/lien-he", 60, 0.06, 40);
  }
  return rows;
}
export const wctx = (rows: Row[]): Ctx => ({ vertical: "digital", rows, col: { ngay: "N", nguon: "S", trang: "G", luot_truy_cap: "T", chuyen_doi: "V", ty_le_thoat: "B" }, labels: {}, dataMax: TODAY, today: TODAY });

/** Search Console 90 ngày: "giày chạy bộ" vị trí ~12 nhiều hiển thị, "mua giày" vị trí 3 nhưng CTR rất thấp, "giày nam" mất lượt nhấp ở 28 ngày cuối. */
export function seoRows(days = 90): Row[] {
  const rows: Row[] = [];
  const start = addDays(TODAY, -(days - 1));
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const late = i >= days - 28;
    const add = (Q: string, imp: number, ctr: number, pos: number) => rows.push({ N: d, Q, K: Math.round(imp * ctr), I: imp, P: pos });
    add("giày chạy bộ", 400, 0.01, 12);
    add("mua giày", 300, 0.02, 3);
    add("giày nam", 200, late ? 0.01 : 0.06, 6);
    for (let q = 0; q < 24; q++) add(`từ khoá ${q}`, 30, 0.04, 4 + (q % 5));
  }
  return rows;
}
export const qctx = (rows: Row[]): Ctx => ({ vertical: "digital", rows, col: { ngay: "N", truy_van: "Q", nhap_chuot: "K", hien_thi: "I", vi_tri: "P" }, labels: {}, dataMax: TODAY, today: TODAY });
