import { NextResponse } from "next/server";
import { z } from "zod";
import { FEEDBACK_STATUSES } from "@/lib/feedback/feedback";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { readJson } from "@/lib/server/read-body";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const Input = z.object({ id: z.string().uuid(), status: z.enum(FEEDBACK_STATUSES) });

/** Đổi trạng thái một góp ý. */
export async function PATCH(request: Request) {
  const g = await adminApi(request, "feedback.view");
  if ("response" in g) return g.response;
  const parsed = Input.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  const { id, status } = parsed.data;
  const { data, error } = await createAdminClient().from("feedback").update({ status }).eq("id", id).select("id").maybeSingle();
  if (error) return NextResponse.json({ error: "Không lưu được." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Góp ý không còn." }, { status: 404 });
  await audit(g.admin, "feedback.status", id, { status });
  return NextResponse.json({ ok: true });
}
