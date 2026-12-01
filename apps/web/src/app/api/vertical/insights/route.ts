import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { loadVerticalInsights } from "@/lib/server/vertical-insights";
import { insightsSupported } from "@/lib/verticals/insights";
import { isVerticalId } from "@/lib/verticals/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(30, 60_000);

/** Phân tích của một subdomain (`?vertical=social`), tính từ các nguồn dữ liệu của workspace. Không dùng AI: số liệu tính bằng công thức cố định. */
export async function GET(req: Request) {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Quá nhiều yêu cầu, thử lại sau ít giây." }, { status: 429 });
  const vertical = new URL(req.url).searchParams.get("vertical");
  if (!isVerticalId(vertical) || !insightsSupported(vertical)) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  const member = await membershipOf(supabase, auth.user.id);
  if (!member) return NextResponse.json({ error: "Bạn chưa có workspace" }, { status: 403 });
  try {
    const result = await loadVerticalInsights(supabase, member.workspaceId, vertical);
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("[api/vertical/insights]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không tải được phân tích, thử lại sau." }, { status: 502 });
  }
}
