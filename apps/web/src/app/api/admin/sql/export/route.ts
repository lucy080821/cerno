import { NextResponse } from "next/server";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { MAX_SQL } from "@/lib/admin/sql";
import { readJson } from "@/lib/server/read-body";

export const dynamic = "force-dynamic";

/** Ghi nhật ký một lần xuất file (file dựng ở trình duyệt từ kết quả đã có): { format, rows, sql }. */
export async function POST(request: Request) {
  const g = await adminApi(request, "sql.run");
  if ("response" in g) return g.response;
  const b = (await readJson(request)) as { format?: unknown; rows?: unknown; sql?: unknown } | null;
  if ((b?.format !== "csv" && b?.format !== "xlsx") || typeof b.rows !== "number" || typeof b.sql !== "string") return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  await audit(g.admin, "sql.export", b.format, { rows: b.rows, sql: b.sql.slice(0, MAX_SQL) });
  return NextResponse.json({ ok: true });
}
