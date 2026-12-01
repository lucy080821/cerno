/**
 * Chuỗi theo ngày dựng từ các ảnh chụp số liệu công khai (hàm thuần, có test).
 * Chênh lệch chỉ tính khi ảnh trước nằm đúng NGÀY LIỀN TRƯỚC; thiếu ngày thì để trống thay vì dồn nhiều ngày vào một ô.
 * Số người đăng ký công khai bị YouTube làm tròn, nên "người đăng ký tăng" của kênh lớn chỉ mang tính tham khảo.
 */
import type { Row } from "@dashboard/chart-engine";
import type { InferredColumn } from "@/lib/google/sheet-data";

export const DAILY_COLUMNS: InferredColumn[] = [
  { name: "Ngày", type: "date" },
  { name: "Người đăng ký", type: "number" },
  { name: "Người đăng ký tăng", type: "number" },
  { name: "Tổng lượt xem kênh", type: "number" },
  { name: "Lượt xem tăng", type: "number" },
  { name: "Số video", type: "number" },
];

export interface Snapshot {
  day: string; // yyyy-mm-dd (giờ Việt Nam)
  subscribers: number | null;
  totalViews: number;
  videoCount: number;
}

/** Số tối đa ảnh chụp giữ lại khi dựng bảng (~2 năm). */
export const MAX_SNAPSHOTS = 730;

/** Ngày yyyy-mm-dd theo giờ Việt Nam (UTC+7). */
export function vnDay(now: Date): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);

export function buildDailyRows(snaps: Snapshot[]): Row[] {
  const sorted = [...snaps].sort((a, b) => a.day.localeCompare(b.day)).slice(-MAX_SNAPSHOTS);
  const byDay = new Map(sorted.map((s) => [s.day, s]));
  return sorted.map((s) => {
    const prev = byDay.get(dayBefore(s.day));
    return {
      Ngày: s.day,
      "Người đăng ký": s.subscribers,
      "Người đăng ký tăng": prev ? diff(s.subscribers, prev.subscribers) : null,
      "Tổng lượt xem kênh": s.totalViews,
      "Lượt xem tăng": prev ? s.totalViews - prev.totalViews : null,
      "Số video": s.videoCount,
    };
  });
}
