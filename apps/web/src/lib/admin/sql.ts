import type { XCell } from "@/lib/samples/xlsx";

/** Phần thuần của trình SQL ở trang quản trị (dùng cả hai phía). Việc cô lập quyền nằm ở migration 0054, không nằm ở đây. */
export const MAX_SQL = 20_000;
export const MAX_ROWS = 5_000;

export interface SqlResult { columns: string[]; rows: unknown[][]; truncated: boolean; ms: number }
export interface SqlColumn { name: string; type: string }
export interface SqlTable { name: string; columns: SqlColumn[] }
export interface SqlRun { id: number; actor_email: string | null; sql: string; status: "running" | "ok" | "error"; row_count: number | null; ms: number | null; error: string | null; created_at: string }
export interface SqlQuery { id: string; name: string; sql: string; created_by: string | null; created_by_email: string | null; updated_at: string }

export type TokenKind = "keyword" | "string" | "number" | "comment" | "func" | "text";
const KEYWORDS = new Set(
  "all and any array as asc between both by case cast collate cross current_date current_timestamp date day desc distinct else end escape except exists explain extract false fetch filter first following for from full group having hour ilike in inner intersect interval is join last lateral leading left like limit materialized month natural not null nulls offset on or order outer over partition preceding range recursive right row rows select similar some table then time timestamp to trailing true unbounded union unnest using values week when where window with within year".split(" "),
);

/** Cắt SQL thành đoạn để tô màu. Nối `text` của mọi đoạn luôn ra đúng chuỗi gốc (lớp màu phải khớp từng ký tự với ô nhập). */
export function tokenize(sql: string): { text: string; kind: TokenKind }[] {
  const out: { text: string; kind: TokenKind }[] = [];
  const re = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*(?:'|$)|\$\$[\s\S]*?(?:\$\$|$))|("(?:[^"]|"")*(?:"|$))|([\p{L}_][\p{L}\p{N}_$]*)|(\d+(?:\.\d+)?)|([\s\S])/gu;
  for (const m of sql.matchAll(re)) {
    const text = m[0];
    let kind: TokenKind = "text";
    if (m[1]) kind = "comment";
    else if (m[2]) kind = "string";
    else if (m[4]) kind = KEYWORDS.has(text.toLowerCase()) ? "keyword" : /^\s*\(/.test(sql.slice(m.index + text.length, m.index + text.length + 20)) ? "func" : "text";
    else if (m[5]) kind = "number";
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ text, kind });
  }
  return out;
}

/** Lỗi Postgres/PostgREST → câu dễ hiểu; null = để nguyên thông báo gốc (sai cột, sai cú pháp... đã đủ rõ). */
export function explainSqlError(code: string | undefined, message: string): string | null {
  if (code === "57014") return "Câu truy vấn chạy quá thời gian cho phép nên đã bị dừng. Thêm điều kiện lọc hoặc giới hạn khoảng ngày.";
  if (/cannot open multi-query plan/.test(message)) return "Mỗi lần chỉ chạy một câu SQL. Bôi đen câu muốn chạy rồi bấm Chạy.";
  if (/cannot open .* query as cursor/.test(message) || code === "25006") return "Chỉ chạy được câu đọc dữ liệu (SELECT, WITH, EXPLAIN).";
  if (code === "42501") return "Bạn chỉ đọc được các bảng trong danh sách bên trái.";
  return null;
}

const cellOf = (v: unknown): XCell => (v === null || v === undefined ? null : typeof v === "number" || typeof v === "string" ? v : JSON.stringify(v));

/** Bảng để xuất file. `csv`: chữ mở đầu bằng = + - @ được chặn bằng dấu nháy để Excel không chạy như công thức. */
export function exportTable(columns: string[], rows: unknown[][], csv: boolean): XCell[][] {
  const safe = (v: XCell) => (csv && typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
  return [columns, ...rows.map((r) => r.map(cellOf))].map((r) => r.map(safe));
}

/** Cột nào vẽ được trên trục giá trị: có ít nhất một số và không có gì ngoài số/null. */
export function numericColumns(columns: string[], rows: unknown[][]): number[] {
  return columns.map((_, i) => i).filter((i) => rows.some((r) => typeof r[i] === "number") && rows.every((r) => r[i] === null || typeof r[i] === "number"));
}

/** information_schema trả từng cột một dòng → gom theo bảng. */
export function groupCatalog(rows: unknown[][]): SqlTable[] {
  const map = new Map<string, SqlColumn[]>();
  for (const [t, name, type] of rows as [string, string, string][]) map.set(t, [...(map.get(t) ?? []), { name, type }]);
  return [...map].map(([name, columns]) => ({ name, columns }));
}
