import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/account-utils";
import { createClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { requestVertical } from "@/lib/server/request-vertical";
import { requireUser } from "@/lib/server/session-user";
import { liveToolDeps } from "@/lib/server/ai-chat/live";
import { loadSources } from "@/lib/server/ai-chat/sources";
import { MAX_INSIGHT_SOURCES, runEditorInsightTool } from "@/lib/server/ai-chat/tools/editor-insights";
import { readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(40, 60_000);

const Body = z.object({
  tool: z.enum(["channel_insights", "video_performance"]),
  args: z.record(z.unknown()).default({}),
  /** Các nguồn dữ liệu của dashboard đang mở: server chọn nguồn đầu tiên phân tích được (cùng cách với /api/chat). */
  sources: z.array(z.string().uuid()).max(MAX_INSIGHT_SOURCES),
});

/**
 * Thực thi công cụ phân tích kênh cho khung chat trong EDITOR (vòng gọi công cụ chạy ở trình duyệt). Quyền đọc nguồn kiểm bằng RLS
 * (nguồn không thuộc quyền người dùng bị bỏ qua). Trả {ok, content}: `content` đã rút gọn để vừa ngân sách token của khung chat.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn hỏi quá nhanh, thử lại sau ít giây." }, { status: 429 });
  const json = await readJson(req);
  if (json === null) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  const sources = await loadSources(supabase, parsed.data.sources);
  const out = await runEditorInsightTool(parsed.data.tool, parsed.data.args, sources, liveToolDeps(supabase), requestVertical(req));
  return NextResponse.json(out, { headers: { "cache-control": "private, no-store" } });
}
