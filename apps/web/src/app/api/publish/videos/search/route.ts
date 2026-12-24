import { NextResponse } from "next/server";
import { findInMedia, MAX_QUERY, MIN_QUERY, type SearchHit } from "@/lib/publish/search";
import type { TSegment } from "@/lib/publish/transcript";
import { guard, jsonError } from "@/lib/server/publish/http";
import { createRateLimiter } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createRateLimiter(60, 60_000);

/**
 * Tìm `?q=` trong lời thoại và mô tả hình của cả thư viện → { hits: { <id>: [{ at, text }] } }. Tên và thẻ giao diện tự lọc.
 * shortcut: đọc lời thoại của tối đa 1.000 mục mỗi lần tìm; thư viện lớn hơn hoặc tìm chậm thì chuyển sang chỉ mục tìm kiếm trong Postgres.
 */
export async function GET(req: Request) {
  const auth = await guard(req, { limiter });
  if (auth instanceof NextResponse) return auth;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY);
  if (q.length < MIN_QUERY) return NextResponse.json({ hits: {} });
  const run = (cols: string) => auth.supabase.from("social_videos").select(cols).eq("workspace_id", auth.workspaceId).eq("status", "ready").order("created_at", { ascending: false }).limit(1000);
  let res = await run("id, segments:transcript->segments, visual_summary");
  // Chưa chạy migration 0039 (mô tả hình) / 0037 (lời thoại): tìm trong phần đang có.
  if (res.error?.code === "42703") res = await run("id, segments:transcript->segments");
  if (res.error?.code === "42703") return NextResponse.json({ hits: {} });
  if (res.error) return jsonError("Không tìm được trong nội dung video", 500);
  const hits: Record<string, SearchHit[]> = {};
  for (const r of (res.data ?? []) as unknown as { id: string; segments: TSegment[] | null; visual_summary?: string | null }[]) {
    const segs = Array.isArray(r.segments) ? r.segments.filter((g) => typeof g?.t === "string" && Number.isFinite(g.s)) : [];
    const found = findInMedia(q, segs, r.visual_summary ?? null);
    if (found.length) hits[r.id] = found;
  }
  return NextResponse.json({ hits });
}
