import { NextResponse } from "next/server";
import { guard, jsonError, missingTable, MIGRATION_MSG } from "@/lib/server/publish/http";
import { signedUrls } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { libraryCoverPath, type Platform, type PostStatus, type VideoItem } from "@/lib/publish/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Thư viện video VÀ ảnh của workspace (giao diện tách hai thư viện theo `kind`) (mới nhất trước), kèm trạng thái đăng trên từng nền tảng và link ảnh thu nhỏ (1 giờ). */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const COLS = "id, title, note, tags, status, size_bytes, duration_sec, width, height, thumbnail_path, created_at, social_posts(platform, status, options)";
  const run = (cols: string) =>
    auth.supabase.from("social_videos").select(cols).eq("workspace_id", auth.workspaceId).neq("status", "failed").order("created_at", { ascending: false }).limit(500);
  // Chưa chạy migration 0040 (kind) / 0037 (analysis_status): đọc lại với ít cột hơn, thư viện vẫn dùng được (mọi mục là video).
  let res = await run(`${COLS}, analysis_status, kind`);
  if (res.error?.code === "42703") res = await run(`${COLS}, analysis_status`);
  if (res.error?.code === "42703") res = await run(COLS);
  const { error } = res;
  const data = res.data as unknown as Record<string, unknown>[] | null;
  if (error) return missingTable(error) ? jsonError(MIGRATION_MSG, 409, { migrationNeeded: true }) : jsonError("Không tải được thư viện video", 500);
  const rows = data ?? [];
  type PostRow = { platform: Platform; status: PostStatus; options?: Record<string, unknown> | null };
  const postsOf = (r: Record<string, unknown>) => (r.social_posts as PostRow[] | null) ?? [];
  // Ảnh bìa người dùng đã chọn cho bài (nếu có) được hiện thay cho khung hình tự động lúc tải lên.
  const covers = new Map(rows.map((r) => [r.id as string, libraryCoverPath(postsOf(r), auth.workspaceId)]));
  const paths = [...rows.map((r) => r.thumbnail_path as string | null), ...covers.values()].filter((p): p is string => !!p);
  const thumbs = await signedUrls(createAdminClient(), [...new Set(paths)]).catch(() => new Map<string, string>());
  const videos: VideoItem[] = rows.map((r) => ({
    id: r.id as string,
    kind: r.kind === "image" ? "image" : "video",
    title: (r.title as string) ?? "",
    note: (r.note as string) ?? "",
    tags: (r.tags as string[]) ?? [],
    status: r.status as VideoItem["status"],
    sizeBytes: r.size_bytes === null ? null : Number(r.size_bytes),
    durationSec: r.duration_sec === null ? null : Number(r.duration_sec),
    width: (r.width as number | null) ?? null,
    height: (r.height as number | null) ?? null,
    thumbnailUrl: (covers.get(r.id as string) && thumbs.get(covers.get(r.id as string)!)) || (r.thumbnail_path ? (thumbs.get(r.thumbnail_path as string) ?? null) : null),
    createdAt: r.created_at as string,
    analysisStatus: ((r.analysis_status as VideoItem["analysisStatus"] | undefined) ?? "none"),
    posts: postsOf(r).map((p) => ({ platform: p.platform, status: p.status })),
  }));
  return NextResponse.json({ videos });
}
