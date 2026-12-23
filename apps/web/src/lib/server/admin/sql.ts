import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { can } from "@/lib/admin/roles";
import { explainSqlError, groupCatalog, MAX_ROWS, type SqlQuery, type SqlResult, type SqlRun, type SqlTable } from "@/lib/admin/sql";
import type { OkAdmin } from "./guard";

const CATALOG = "select table_name, column_name, data_type from information_schema.columns where table_schema = 'analytics' order by table_name, ordinal_position";

/** Bảng và cột analyst đọc được; null nếu chưa chạy migration 0054. */
export async function loadCatalog(): Promise<SqlTable[] | null> {
  const { data, error } = await createAdminClient().rpc("admin_run_sql", { p_sql: CATALOG, p_limit: MAX_ROWS });
  if (error) {
    console.warn("[admin] sql catalog:", error.message);
    return null;
  }
  return groupCatalog((data as SqlResult).rows);
}

/** 100 lần chạy gần nhất: người quản lý đội thấy của mọi người, analyst thấy của mình. */
export async function loadRuns(admin: OkAdmin): Promise<SqlRun[]> {
  let q = createAdminClient().from("admin_sql_runs").select("id, actor_email, sql, status, row_count, ms, error, created_at").order("created_at", { ascending: false }).limit(100);
  if (!can(admin.role, "team.manage")) q = q.eq("actor_id", admin.userId);
  return ((await q).data ?? []) as SqlRun[];
}

export async function loadQueries(): Promise<SqlQuery[]> {
  const { data } = await createAdminClient().from("admin_sql_queries").select("id, name, sql, created_by, created_by_email, updated_at").order("name");
  return (data ?? []) as SqlQuery[];
}

/** Ghi nhật ký TRƯỚC rồi mới chạy: không ghi được thì không chạy, tiến trình chết giữa chừng vẫn còn dấu vết. */
export async function runSql(admin: OkAdmin, sql: string): Promise<{ result: SqlResult } | { error: string; detail?: string; status: number }> {
  const db = createAdminClient();
  const { data: run, error: logError } = await db.from("admin_sql_runs").insert({ actor_id: admin.userId, actor_email: admin.email, sql }).select("id").single();
  if (logError) {
    console.warn("[admin] sql log:", logError.message);
    return { error: "Không ghi được nhật ký nên không chạy. Kiểm tra migration 0054_admin_sql.sql đã chạy chưa.", status: 409 };
  }
  const t0 = Date.now();
  const { data, error } = await db.rpc("admin_run_sql", { p_sql: sql, p_limit: MAX_ROWS });
  const ms = Date.now() - t0;
  const patch = error ? { status: "error", ms, error: error.message.slice(0, 500) } : { status: "ok", ms, row_count: (data as SqlResult).rows.length };
  const { error: endError } = await db.from("admin_sql_runs").update(patch).eq("id", run.id);
  if (endError) console.warn("[admin] sql log:", endError.message);
  if (!error) return { result: { ...(data as Omit<SqlResult, "ms">), ms } };
  const raw = [error.message, error.hint].filter(Boolean).join("\n");
  const friendly = explainSqlError(error.code, error.message);
  return friendly ? { error: friendly, detail: raw, status: 400 } : { error: raw, status: 400 };
}
