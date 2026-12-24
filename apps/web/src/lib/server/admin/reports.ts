import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { reportSql, toRows, type Report, type Row } from "@/lib/admin/reports";
import type { SqlResult } from "@/lib/admin/sql";

const memo = new Map<string, { at: number; value: (Row[] | null)[] }>();
const TTL = 60_000;

/** Kết quả từng khối theo thứ tự; null = khối đó đọc lỗi (các khối khác vẫn hiện). Nhớ 60 giây như trang Tổng quan. */
export async function loadReport(report: Report, days: number): Promise<(Row[] | null)[]> {
  const key = `${report.id}:${days}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const db = createAdminClient();
  const value = await Promise.all(report.blocks.map(async (b) => {
    const { data, error } = await db.rpc("admin_run_sql", { p_sql: reportSql(b, days) });
    if (!error) return toRows(data as SqlResult);
    console.warn(`[admin] report ${report.id}/${b.id}:`, error.message);
    return null;
  }));
  if (!value.includes(null)) memo.set(key, { at: Date.now(), value });
  return value;
}
