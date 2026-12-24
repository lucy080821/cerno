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

export interface Suggestion { label: string; insert: string; detail: string; icon: "table" | "db" | "code" }
const PHRASES = "select|from|where|group by|order by|limit|join|left join|on|and|or|not|as|asc|desc|having|distinct|with|union all|case|when|then|else|end|in|is null|is not null|between|ilike|like|exists|interval|filter|over|partition by|offset|true|false|null|using|cross join|lateral|extract|cast|nulls last|explain".split("|");
const FUNCS = "count sum avg min max round coalesce nullif date_trunc to_char now greatest least lower upper length string_agg array_agg percentile_cont row_number rank lag lead generate_series".split(" ");

/**
 * Gợi ý tại con trỏ: sau from/join là bảng, sau `bảng.` hoặc `bí_danh.` là cột của bảng đó, còn lại là cột (ưu tiên bảng đang dùng trong câu),
 * hàm và từ khoá. `force` = Ctrl+Space (gợi ý cả khi chưa gõ chữ nào). `from` = vị trí bắt đầu phần chữ sẽ bị thay.
 * shortcut: đọc câu bằng regex nên không biết cột của CTE/truy vấn con; cần thì chuyển sang bộ phân tích cú pháp SQL.
 */
export function suggest(sql: string, caret: number, tables: SqlTable[], force = false): { from: number; word: string; items: Suggestion[] } | null {
  const last = tokenize(sql.slice(0, caret)).at(-1);
  if (last && (last.kind === "comment" || last.kind === "string")) return null;
  // Xoá trắng chuỗi và ghi chú (giữ độ dài) để dấu ; hay chữ "from" bên trong không gây nhầm.
  const clean = tokenize(sql).map((t) => (t.kind === "comment" || t.kind === "string" ? t.text.replace(/[^\n]/g, " ") : t.text)).join("");
  const start = clean.lastIndexOf(";", caret - 1) + 1;
  const end = clean.indexOf(";", caret);
  const stmt = clean.slice(start, end < 0 ? undefined : end);
  const head = clean.slice(start, caret);
  const word = /[\p{L}_][\p{L}\p{N}_$]*$/u.exec(head)?.[0] ?? "";
  const before = head.slice(0, head.length - word.length);
  if (/\d$/.test(before)) return null;

  const byName = new Map(tables.map((t) => [t.name, t]));
  const used = new Map<string, SqlTable>();
  for (const m of stmt.matchAll(/(?:\bfrom|\bjoin|,)\s+(?:analytics\s*\.\s*)?(\w+)\b(?:\s+(?:as\s+)?([a-z_]\w*))?/gi)) {
    const t = byName.get(m[1]!.toLowerCase());
    if (!t) continue;
    used.set(t.name, t);
    if (m[2] && !KEYWORDS.has(m[2].toLowerCase())) used.set(m[2].toLowerCase(), t);
  }
  const tableItems: Suggestion[] = tables.map((t) => ({ label: t.name, insert: t.name, detail: "table", icon: "table" }));
  const colItems = (ts: Iterable<SqlTable>, withTable: boolean): Suggestion[] => {
    const seen = new Map<string, Suggestion>();
    for (const t of new Set(ts)) for (const c of t.columns) if (!seen.has(c.name)) seen.set(c.name, { label: c.name, insert: c.name, detail: withTable ? t.name : c.type.replace("timestamp with time zone", "timestamptz"), icon: "db" });
    return [...seen.values()];
  };
  const w = word.toLowerCase();
  const pick = (all: Suggestion[]) => {
    if (w && all.some((x) => x.label === w)) return null; // đã gõ đủ: không chặn phím Enter
    const hit = w ? [...all.filter((x) => x.label.startsWith(w)), ...(w.length > 1 ? all.filter((x) => x.icon !== "code" && x.label.indexOf(w) > 0) : [])] : all;
    return hit.length ? { from: caret - word.length, word, items: hit.slice(0, 50) } : null;
  };

  const dot = /(\w+)\s*\.\s*$/.exec(before);
  if (dot) {
    const q = dot[1]!.toLowerCase();
    if (q === "analytics") return pick(tableItems);
    const t = used.get(q) ?? byName.get(q);
    return t ? pick(colItems([t], false)) : null;
  }
  // Mệnh đề gần nhất là from/join và con trỏ đứng ngay sau nó hoặc sau dấu phẩy → chỗ của tên bảng.
  if (/\b(?:from|join)\s+(?:[\w.]+(?:\s+(?!(?:where|group|order|on|limit|having|union|using|select)\b)\w+){0,2}\s*,\s*)*$/i.test(before)) {
    const ctes = [...stmt.matchAll(/(?:\bwith(?:\s+recursive)?|,)\s*(\w+)\s+as\s*(?:(?:not\s+)?materialized\s*)?\(/gi)].map((m): Suggestion => ({ label: m[1]!.toLowerCase(), insert: m[1]!, detail: "with", icon: "table" }));
    return pick([...ctes, ...tableItems, { label: "analytics", insert: "analytics", detail: "schema", icon: "db" }]);
  }
  if (!word && !force) return null;
  const upper = word.length > 1 && word === word.toUpperCase() && /[A-Z]/.test(word);
  const cased = (x: string) => (upper ? x.toUpperCase() : x);
  return pick([
    ...(used.size ? colItems(used.values(), false) : []),
    ...[...used].filter(([name, t]) => name !== t.name).map(([name, t]): Suggestion => ({ label: name, insert: name, detail: t.name, icon: "table" })),
    ...PHRASES.map((x): Suggestion => ({ label: x, insert: cased(x), detail: "", icon: "code" })),
    ...FUNCS.map((x): Suggestion => ({ label: x, insert: `${cased(x)}(`, detail: "function", icon: "code" })),
    // Chưa có from: gợi ý cột của mọi bảng, kèm tên bảng để biết mà viết from.
    ...(used.size ? [] : colItems(tables, true)),
  ]);
}
