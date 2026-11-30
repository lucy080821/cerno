import { toIsoDate, type Cell, type Row } from "@dashboard/chart-engine";
import type { Ctx, VTodo } from "./types";

export const num = (c: Cell | undefined): number | null => {
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  if (typeof c === "string" && c.trim() !== "") {
    const n = Number(c.replace(/,/g, "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

export const str = (c: Cell | undefined): string | null => (typeof c === "string" && c.trim() !== "" ? c.trim() : typeof c === "number" ? String(c) : null);

export const dayOf = (c: Cell | undefined): string | null => toIsoDate(c);

export function addDays(iso: string, n: number): string {
  const t = Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export interface Win {
  from: string;
  to: string;
}

/** `days` ngày kết thúc ở `end` (gồm cả hai đầu). */
export const windowEnding = (end: string, days: number): Win => ({ from: addDays(end, -(days - 1)), to: end });
export const inWin = (d: string | null, w: Win): boolean => d !== null && d >= w.from && d <= w.to;

/** Hai khoảng 7 ngày liền kề: tuần cuối của dữ liệu và tuần liền trước. */
export function weeks(dataMax: string): { cur: Win; prev: Win } {
  return { cur: windowEnding(dataMax, 7), prev: windowEnding(addDays(dataMax, -7), 7) };
}

/** Cộng các cột số theo khoá (null = gộp tất cả) trong một khoảng; ô không phải số được coi là 0 nhưng đếm `seen` để biết cột có dữ liệu thật. */
export function sumBy(rows: Row[], dateCol: string, win: Win, keyOf: (r: Row) => string | null, valCols: (string | undefined)[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const r of rows) {
    if (!inWin(dayOf(r[dateCol]), win)) continue;
    const key = keyOf(r);
    if (key === null) continue;
    let acc = out.get(key);
    if (!acc) out.set(key, (acc = valCols.map(() => 0)));
    valCols.forEach((c, i) => {
      if (c) acc![i] += num(r[c]) ?? 0;
    });
  }
  return out;
}

export const total = (m: Map<string, number[]>, i: number): number => [...m.values()].reduce((s, v) => s + v[i], 0);

/** Giữ tối đa `n` việc mỗi loại (đã sắp theo mức quan trọng do người gọi). */
export function capPerKind(list: VTodo[], n = 3): VTodo[] {
  const seen = new Map<string, number>();
  return list.filter((t) => {
    const k = (seen.get(t.kind) ?? 0) + 1;
    seen.set(t.kind, k);
    return k <= n;
  });
}

export const slug = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60);

export const ctxMissing = (ctx: Ctx, roles: string[]): string[] => roles.filter((r) => !ctx.col[r]).map((r) => ctx.labels[r] ?? r);
