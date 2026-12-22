import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { planForWorkspace } from "@/lib/server/plan";
import { scenarioViolation } from "@/lib/plan";
import { SaveScenarioInput } from "@/lib/profit/scenarios";
import { readText } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const readLimited = createRateLimiter(120, 60_000);
const writeLimited = createRateLimiter(30, 60_000);
const NO_STORE = { "cache-control": "private, no-store" };
const UUID = /^[0-9a-f-]{36}$/i;

/** Danh sách kịch bản đã lưu của workspace (mới nhất trước). */
export async function GET() {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (readLimited(auth.user.id)) return NextResponse.json({ error: "Quá nhiều yêu cầu, thử lại sau ít giây." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  const { data, error } = await supabase
    .from("pricing_scenarios")
    .select("id, name, spec, created_at")
    .eq("workspace_id", member.workspaceId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    // Chưa chạy migration 0033: trang vẫn chạy, chỉ không có kịch bản đã lưu.
    return NextResponse.json({ available: false, editable: member.editable, scenarios: [] }, { headers: NO_STORE });
  }
  return NextResponse.json({ available: true, editable: member.editable, scenarios: data ?? [] }, { headers: NO_STORE });
}

/** Lưu một kịch bản. Chỉ owner/editor; số lượng theo gói (cả workspace). */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (writeLimited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít giây." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  if (!member.editable) return NextResponse.json({ error: "Bạn không có quyền sửa dữ liệu của workspace này." }, { status: 403 });
  const text = await readText(req, 5_000);
  if (text === null) return NextResponse.json({ error: "Yêu cầu quá lớn" }, { status: 413 });
  let parsed;
  try {
    parsed = SaveScenarioInput.safeParse(JSON.parse(text));
  } catch {
    return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Kịch bản không hợp lệ" }, { status: 400 });

  const plan = await planForWorkspace(member.workspaceId);
  const { count, error: countError } = await supabase
    .from("pricing_scenarios")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", member.workspaceId);
  if (countError) return NextResponse.json({ error: "Chưa lưu được kịch bản: cần chạy migration 0033 trên Supabase." }, { status: 409 });
  const violation = scenarioViolation(plan, count ?? 0);
  if (violation) return NextResponse.json({ error: violation.message, code: violation.code }, { status: 403 });

  const { data, error } = await supabase
    .from("pricing_scenarios")
    .insert({ workspace_id: member.workspaceId, name: parsed.data.name, spec: parsed.data.spec, created_by: auth.user.id })
    .select("id, name, spec, created_at")
    .single();
  if (error || !data) {
    console.error("[api/profit/scenarios] lưu", error?.message);
    return NextResponse.json({ error: "Không lưu được, thử lại sau." }, { status: 502 });
  }
  return NextResponse.json({ scenario: data }, { headers: NO_STORE });
}

/** Xoá một kịch bản (`?id=`). */
export async function DELETE(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (writeLimited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít giây." }, { status: 429 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  if (!member.editable) return NextResponse.json({ error: "Bạn không có quyền sửa dữ liệu của workspace này." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Mã kịch bản không hợp lệ" }, { status: 400 });
  const { error } = await supabase.from("pricing_scenarios").delete().eq("id", id).eq("workspace_id", member.workspaceId);
  if (error) return NextResponse.json({ error: "Không xoá được, thử lại sau." }, { status: 502 });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
