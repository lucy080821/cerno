import { inferKind, maxRowsFor, parseDuration, parseNumber, MAX_COLUMNS, type ColumnType, type InferredColumn } from "@/lib/google/sheet-data";
import type { Cell, Row } from "@dashboard/chart-engine";
import type { RawCell, RawTable } from "@/lib/orders/files";

/**
 * Biến một sheet Excel/CSV BẤT KỲ (không phải file đơn hàng) thành bảng có kiểu cột, như nguồn Google Sheets.
 * Khác `sheetToTable`: ô Excel đã có kiểu thật (số, ngày), nên cột toàn số/ngày được giữ nguyên kiểu thay vì đổi qua chữ rồi đoán lại
 * (đổi qua chữ làm "1.234" bị đọc thành 1234). Chỉ cột chữ (mọi ô CSV) mới đi qua bộ đoán kiểu số kiểu Việt/Anh.
 */
export interface UploadTable {
  columns: InferredColumn[];
  rows: Row[];
  /** Dòng tiêu đề đã dùng (0 = dòng đầu). */
  headerRow: number;
  truncated: boolean;
  /** Số dòng dữ liệu đã bỏ vì trống hoàn toàn. */
  skippedBlank: number;
}

const PLACEHOLDER = /^(-|–|—|n\/a|na|null|none|#n\/a|#div\/0!|#value!|#ref!)$/i;
const blankText = (v: string) => v.trim() === "" || PLACEHOLDER.test(v.trim());
const isBlank = (c: RawCell) => c === null || c === undefined || (typeof c === "string" && blankText(c));

const pad = (n: number) => String(n).padStart(2, "0");

/** Date của Excel → "yyyy-mm-dd" (kèm " hh:mm" nếu có giờ). Excel lưu ngày theo UTC nên đọc bằng getter UTC. */
export function formatDateCell(d: Date): string {
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return d.getUTCHours() || d.getUTCMinutes() ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : day;
}

const text = (c: RawCell): string => {
  if (c === null || c === undefined) return "";
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? "" : formatDateCell(c);
  return String(c);
};

/** Dòng tiêu đề = dòng đầu có ít nhất 2 ô có chữ (hoặc 1 nếu cả bảng chỉ có 1 cột), tìm trong 15 dòng đầu. */
export function findHeaderRow(rows: RawTable): number {
  const filled = (r: RawCell[]) => r.filter((c) => !isBlank(c)).length;
  const widest = Math.max(0, ...rows.slice(0, 15).map(filled));
  const need = widest >= 2 ? 2 : 1;
  const i = rows.slice(0, 15).findIndex((r) => filled(r) >= need);
  return i < 0 ? 0 : i;
}

function dedupe(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    const base = h.trim() || `Cột ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

type Plan = "number" | "date" | "boolean" | "text";

function planOf(cells: RawCell[]): Plan {
  const filled = cells.filter((c) => !isBlank(c));
  if (!filled.length) return "text";
  if (filled.every((c) => typeof c === "number" && Number.isFinite(c))) return "number";
  if (filled.every((c) => c instanceof Date && !Number.isNaN(c.getTime()))) return "date";
  if (filled.every((c) => typeof c === "boolean")) return "boolean";
  return "text";
}

export function tableFromRaw(raw: RawTable): UploadTable | null {
  const grid = raw.filter((r) => Array.isArray(r));
  if (!grid.length) return null;
  const headerRow = findHeaderRow(grid);
  const header = grid[headerRow] ?? [];
  // Bỏ các cột không có tiêu đề lẫn dữ liệu ở bên phải (Excel hay kéo dài vùng dùng).
  const body = grid.slice(headerRow + 1);
  const width = Math.min(
    MAX_COLUMNS,
    Math.max(
      0,
      ...header.map((c, i) => (isBlank(c) && !body.some((r) => !isBlank(r[i])) ? 0 : i + 1)),
    ),
  );
  if (width === 0) return null;
  const headers = dedupe(Array.from({ length: width }, (_, i) => text(header[i])));

  const nonEmpty = body.filter((r) => r.slice(0, width).some((c) => !isBlank(c)));
  const skippedBlank = body.length - nonEmpty.length;
  const cap = maxRowsFor(width);
  const used = nonEmpty.slice(0, cap);

  const cols = headers.map((_, ci) => used.map((r) => r[ci]));
  const plans = cols.map(planOf);
  // Cột chữ: đoán kiểu trên chuỗi (CSV, hoặc Excel trộn nhiều kiểu).
  const kinds = cols.map((cells, ci) => (plans[ci] === "text" ? inferKind(cells.map(text)) : plans[ci]));

  const columns: InferredColumn[] = headers.map((name, ci) => {
    const k = kinds[ci];
    const type: ColumnType = k === "duration" ? "number" : (k as ColumnType);
    return { name, type, ...(k === "duration" ? { unit: "giây" } : {}) };
  });

  const rows = used.map((r) => {
    const row: Row = {};
    headers.forEach((name, ci) => {
      const c = r[ci];
      const k = kinds[ci];
      let v: Cell = null;
      if (!isBlank(c)) {
        if (plans[ci] === "number") v = c as number;
        else if (plans[ci] === "date") v = formatDateCell(c as Date);
        else if (plans[ci] === "boolean") v = c as boolean;
        else {
          const s = text(c).trim();
          if (k === "number") v = typeof c === "number" ? c : parseNumber(s);
          else if (k === "duration") v = parseDuration(s);
          else if (k === "boolean") v = typeof c === "boolean" ? c : /^(true|đúng)$/i.test(s);
          else v = s;
        }
      }
      row[name] = v;
    });
    return row;
  });
  return { columns, rows, headerRow, truncated: nonEmpty.length > cap, skippedBlank };
}
