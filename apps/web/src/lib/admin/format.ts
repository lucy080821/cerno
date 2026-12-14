export const fmtVnd = (n: number): string => `${Math.round(n).toLocaleString("vi-VN")}đ`;
export const fmtNum = (n: number): string => Math.round(n).toLocaleString("vi-VN");
export const fmtUsd = (micro: number): string => `$${(micro / 1_000_000).toFixed(micro >= 1_000_000 ? 2 : 4)}`;
export function fmtBytes(b: number): string {
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(b / 1024)} KB`;
}
/** Thay đổi so với kỳ trước, dạng "+12%"; null khi kỳ trước bằng 0. */
export function fmtDelta(cur: number, prev: number): string | null {
  if (!prev) return null;
  const p = Math.round(((cur - prev) / prev) * 100);
  return `${p >= 0 ? "+" : ""}${p}%`;
}
export const pct = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 100) : 0);
/** "14/12/2026 09:30" theo giờ VN. */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const d = new Date(t + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
