import { NextResponse, type NextRequest } from "next/server";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { sameOrigin } from "@/lib/account-utils";
import { requireEditor } from "@/lib/orders/request";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { inWorkspaceQueue } from "@/lib/server/workspace-queue";
import { UploadError } from "@/lib/uploads/file-source";
import { YouTubeError, isYoutubeSourceId } from "@/lib/youtube/api";
import { refreshYoutube } from "@/lib/youtube/source";
import { readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limited = createRateLimiter(10, 10 * 60 * 1000);

/** Cập nhật ngay số liệu của một nguồn YouTube đã kết nối. Body JSON `{ sourceId }`. */
export async function POST(request: NextRequest) {
  await ensureRuntimeConfig();
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const auth = await requireEditor();
  if (!auth.ok) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn thao tác quá nhanh, thử lại sau ít phút." }, { status: 429 });
  const body = (await readJson(request)) as { sourceId?: unknown } | null;
  if (typeof body?.sourceId !== "string") return NextResponse.json({ error: "Thiếu mã nguồn" }, { status: 400 });
  // Đọc qua RLS: chỉ thấy nguồn thuộc workspace của mình.
  const { data: src } = await auth.supabase.from("data_sources").select("id, workspace_id, spreadsheet_id").eq("id", body.sourceId).maybeSingle();
  if (!src || src.workspace_id !== auth.workspaceId || !isYoutubeSourceId(src.spreadsheet_id as string)) return NextResponse.json({ error: "Không tìm thấy nguồn YouTube" }, { status: 404 });
  try {
    const r = await inWorkspaceQueue(auth.workspaceId, () =>
      refreshYoutube({ db: auth.supabase, admin: createAdminClient(), userId: auth.user.id, workspaceId: auth.workspaceId, sourceId: src.id as string, spreadsheetId: src.spreadsheet_id as string }),
    );
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof YouTubeError || e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[api/youtube/refresh]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không cập nhật được kênh." }, { status: 500 });
  }
}
