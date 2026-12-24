import { NextResponse } from "next/server";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, feedbackSheet, type FeedbackRow } from "@/lib/feedback/feedback";
import { buildXlsx } from "@/lib/samples/xlsx";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const STEP = 1000; // PostgREST trả tối đa 1.000 dòng mỗi lượt
const MAX = 20_000; // shortcut: file chỉ gồm 20.000 góp ý mới nhất, đủ tới khi vượt con số đó thì thêm lọc theo ngày

/** Tải Excel các góp ý theo bộ lọc `status`, `kind` đang chọn (không gồm ảnh). */
export async function GET(request: Request) {
  const g = await adminApi(request, "feedback.view");
  if ("response" in g) return g.response;
  const p = new URL(request.url).searchParams;
  const status = FEEDBACK_STATUSES.find((x) => x === p.get("status"));
  const kind = FEEDBACK_KINDS.find((x) => x === p.get("kind"));
  const db = createAdminClient();
  const rows: FeedbackRow[] = [];
  while (rows.length < MAX) {
    let q = db.from("feedback").select("id, created_at, kind, rating, message, name, email, page, status").order("created_at", { ascending: false }).order("id").range(rows.length, rows.length + STEP - 1);
    if (status) q = q.eq("status", status);
    if (kind) q = q.eq("kind", kind);
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: "Chưa xuất được, bạn thử lại sau." }, { status: 500 });
    rows.push(...(data as unknown as FeedbackRow[]));
    if (data.length < STEP) break;
  }
  await audit(g.admin, "feedback.export", null, { rows: rows.length, status, kind });
  return new NextResponse(Buffer.from(buildXlsx([{ name: "Gop y", rows: feedbackSheet(rows), header: true, wrap: true, widths: [18, 18, 8, 80, 22, 30, 18, 14] }])), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="cerno-gop-y-${new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)}.xlsx"`,
      "x-content-type-options": "nosniff",
    },
  });
}
