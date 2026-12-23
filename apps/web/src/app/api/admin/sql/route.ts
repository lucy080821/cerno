import { NextResponse } from "next/server";
import { adminApi } from "@/lib/server/admin/guard";
import { runSql } from "@/lib/server/admin/sql";
import { MAX_SQL } from "@/lib/admin/sql";
import { readJson } from "@/lib/server/read-body";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Chạy một câu SQL chỉ đọc: { sql }. */
export async function POST(request: Request) {
  const g = await adminApi(request, "sql.run");
  if ("response" in g) return g.response;
  const b = (await readJson(request)) as { sql?: unknown } | null;
  const sql = typeof b?.sql === "string" ? b.sql.trim() : "";
  if (!sql || sql.length > MAX_SQL) return NextResponse.json({ error: "Câu SQL trống hoặc quá dài." }, { status: 400 });
  const r = await runSql(g.admin, sql);
  return "result" in r ? NextResponse.json(r.result) : NextResponse.json({ error: r.error, detail: r.detail }, { status: r.status });
}
