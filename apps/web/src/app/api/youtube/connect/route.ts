import { NextResponse, type NextRequest } from "next/server";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { sameOrigin } from "@/lib/account-utils";
import { requireEditor } from "@/lib/orders/request";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { inWorkspaceQueue } from "@/lib/server/workspace-queue";
import { UploadError } from "@/lib/uploads/file-source";
import { YouTubeError } from "@/lib/youtube/api";
import { connectYoutube } from "@/lib/youtube/source";
import { readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(6, 10 * 60 * 1000);

/** Kết nối kênh YouTube bằng link: lấy số liệu công khai và lưu thành nguồn dữ liệu của workspace. Body JSON `{ input }`. */
export async function POST(request: NextRequest) {
  await ensureRuntimeConfig();
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const auth = await requireEditor();
  if (!auth.ok) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít phút." }, { status: 429 });
  const body = (await readJson(request)) as { input?: unknown } | null;
  if (typeof body?.input !== "string" || body.input.length > 300) return NextResponse.json({ error: "Hãy dán link kênh YouTube." }, { status: 400 });
  try {
    const result = await inWorkspaceQueue(auth.workspaceId, () =>
      connectYoutube({ user: auth.supabase, admin: createAdminClient(), userId: auth.user.id, workspaceId: auth.workspaceId, input: body.input as string }),
    );
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof YouTubeError || e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[api/youtube/connect]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không kết nối được kênh." }, { status: 500 });
  }
}
