import { NextResponse } from "next/server";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { loadTrial, saveTrial } from "@/lib/server/admin/data";
import { parseTrialInput } from "@/lib/admin/trial";
import { readJson } from "@/lib/server/read-body";

export const dynamic = "force-dynamic";

/** Đặt hoặc tắt đợt dùng thử mọi workspace. Body: { until: "yyyy-mm-dd" | "" }. */
export async function PUT(request: Request) {
  const g = await adminApi(request, "trial.edit");
  if ("response" in g) return g.response;
  const body = (await readJson(request)) as { until?: unknown } | null;
  const parsed = parseTrialInput(body?.until);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const before = await loadTrial();
  if (!(await saveTrial(parsed.value))) return NextResponse.json({ error: "Không lưu được. Kiểm tra migration 0032 (app_config)." }, { status: 500 });
  await audit(g.admin, "trial.set", "TRIAL_ALL_PAID_UNTIL", { before, after: parsed.value });
  return NextResponse.json({ ok: true, value: parsed.value });
}
