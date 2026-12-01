/** Thống kê nhỏ dùng chung cho các phép phân tích (hàm thuần). */

export const sum = (xs: number[]): number => xs.reduce((s, x) => s + x, 0);

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export const mean = (xs: number[]): number => (xs.length ? sum(xs) / xs.length : 0);

/** Hệ số tương quan Pearson; null khi một dãy không đổi hoặc quá ngắn. */
export function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

/** Điểm z "chắc" (dựa trên trung vị và MAD): null khi dữ liệu phẳng (MAD = 0). */
export function robustZ(x: number, xs: number[]): number | null {
  const med = median(xs);
  const mad = median(xs.map((v) => Math.abs(v - med)));
  if (mad === 0) return null;
  return (0.6745 * (x - med)) / mad;
}

/** Thứ trong tuần của ngày yyyy-mm-dd: 0 = Thứ 2 … 6 = Chủ nhật. */
export function weekdayOf(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Thứ Hai đầu tuần của ngày yyyy-mm-dd. */
export function weekStart(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`) - weekdayOf(iso) * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Làm tròn tỉ lệ 2 chữ số thập phân để tham số gọn và so sánh ổn định. */
export const r2 = (x: number): number => Math.round(x * 100) / 100;
export const r1 = (x: number): number => Math.round(x * 10) / 10;

/** Gom phần tử theo khoá, giữ thứ tự xuất hiện. */
export function groupBy<T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x);
    const list = m.get(k);
    if (list) list.push(x);
    else m.set(k, [x]);
  }
  return m;
}
