import { NextResponse } from "next/server";
import { SubtitleDoc } from "@/lib/publish/subtitles";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NEED_MIGRATION = "Phụ đề cần chạy migration 0038_video_subtitles.sql trên Supabase.";

/** Lưu các dòng phụ đề + kiểu chữ người dùng đã chỉnh (qua RLS bằng client của người dùng). */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = SubtitleDoc.safeParse(await readJson(req, 1024 * 1024));
  if (!parsed.success) return jsonError("Phụ đề không hợp lệ", 400);
  const { data, error } = await auth.supabase
    .from("social_videos")
    .update({ subtitles: parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .select("id");
  if (error?.code === "42703" || /subtitles/.test(error?.message ?? "")) return jsonError(NEED_MIGRATION, 409, { migrationNeeded: true });
  if (error || !data?.length) return jsonError("Không lưu được phụ đề", error ? 500 : 404);
  return NextResponse.json({ ok: true });
}
