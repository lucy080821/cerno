import { NextResponse } from "next/server";
import { z } from "zod";
import { parseSubtitleDoc } from "@/lib/publish/subtitles";
import { parseTranscript, plainText, type TSegment } from "@/lib/publish/transcript";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { removeObjects, removeVideoCovers, signedUrl, subtitledPath, thumbPath, videoViewUrl } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Link xem video (1 giờ) để xem trước trong màn soạn bài, kèm kết quả AI đọc video: trạng thái, ngôn ngữ, lời thoại (chữ thuần)
 * và bản nháp caption đã soạn sẵn. Chưa chạy migration 0037 thì chỉ có link.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const run = (cols: string) => auth.supabase.from("social_videos").select(cols).eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  const A = "storage_path, size_bytes, analysis_status, analysis_error, transcript, ai_draft";
  let res = await run(`${A}, subtitles, subtitled_path, subtitled_size, subtitled_at`);
  if (res.error?.code === "42703") res = await run(A);
  if (res.error?.code === "42703") res = await run("storage_path, size_bytes");
  const row = res.data as unknown as Record<string, unknown> | null;
  if (!row) return jsonError("Không tìm thấy video", 404);
  // Mô tả hình ảnh AI soạn (migration 0039): đọc riêng để thiếu cột không làm hỏng phần còn lại.
  const vis = await run("visual_summary");
  const visual = vis.error ? null : (((vis.data as unknown as { visual_summary?: string | null } | null)?.visual_summary) ?? null);
  // Gợi ý thuật ngữ nghe sai (migration 0050): đọc riêng như visual.
  const ts = await run("term_suggestions");
  const terms = ts.error ? [] : (((ts.data as unknown as { term_suggestions?: unknown } | null)?.term_suggestions) ?? []);
  const admin = createAdminClient();
  const url = await videoViewUrl(admin, row.storage_path as string | null, row.size_bytes as number | null);
  const subPath = (row.subtitled_path as string | null | undefined) ?? null;
  const subUrl = await signedUrl(admin, subPath);
  const tr = parseTranscript(row.transcript);
  const draft = (row.ai_draft ?? null) as { captions?: unknown; lang?: string } | null;
  return NextResponse.json({
    url,
    analysis: {
      status: (row.analysis_status as string | undefined) ?? "none",
      error: (row.analysis_error as string | null | undefined) ?? null,
      language: tr?.language ?? null,
      transcript: tr ? plainText(tr) : null,
      /** Mô tả hình ảnh do AI xem khung hình (null nếu chưa xem). */
      visual,
      terms: Array.isArray(terms) ? terms : [],
      draft: draft?.captions ?? null,
      /** Các câu của lời thoại có mốc thời gian (nền để dựng phụ đề). */
      segments: (tr?.segments ?? []) as TSegment[],
    },
    subtitles: parseSubtitleDoc(row.subtitles),
    subtitled: subPath ? { size: Number(row.subtitled_size ?? 0), at: (row.subtitled_at as string | null) ?? null, url: subUrl } : null,
  });
}

const Patch = z.object({
  title: z.string().trim().max(200).optional(),
  note: z.string().max(2000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});

/** Sửa tên, ghi chú, thẻ (qua RLS bằng client của người dùng). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = Patch.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { data, error } = await auth.supabase
    .from("social_videos")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .select("id");
  if (error || !data?.length) return jsonError("Không lưu được", error ? 500 : 404);
  return NextResponse.json({ ok: true });
}

/**
 * Xoá video: file trên Storage (không tự xoá theo DB) + dòng DB (bài đăng xoá theo). Bài ĐÃ đăng trên nền tảng KHÔNG bị gỡ.
 * Không cho xoá khi có bài đang đăng dở.
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const admin = createAdminClient();
  const { data: row } = await admin.from("social_videos").select("id, storage_path, thumbnail_path").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!row) return jsonError("Không tìm thấy video", 404);
  const { count } = await admin.from("social_posts").select("id", { count: "exact", head: true }).eq("video_id", id).in("status", ["publishing", "processing"]);
  if ((count ?? 0) > 0) return jsonError("Video đang được đăng, đợi xong rồi hãy xoá.", 409);
  await removeObjects(admin, [row.storage_path as string | null, (row.thumbnail_path as string | null) ?? thumbPath(auth.workspaceId, id), subtitledPath(auth.workspaceId, id)]).catch(() => undefined);
  await removeVideoCovers(admin, auth.workspaceId, id).catch(() => undefined);
  const { error } = await admin.from("social_videos").delete().eq("id", id);
  if (error) return jsonError("Không xoá được video", 500);
  return NextResponse.json({ ok: true });
}
