import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { COVER_MAX_BYTES, COVER_PATH_RE } from "@/lib/publish/types";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { coverBelongs, coverPath, signedUrl, VIDEO_BUCKET } from "@/lib/server/publish/storage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Input = z.object({ videoId: z.string().uuid(), size: z.number().int().positive() });

/** Xin link tải ảnh bìa (JPEG, trình duyệt đã nén ≤ 2 MB) cho một video. Ảnh chỉ được dùng khi người dùng lưu bài. */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  if (parsed.data.size > COVER_MAX_BYTES) return jsonError("Ảnh bìa lớn hơn 2 MB.", 413);
  const admin = createAdminClient();
  const { data: video } = await admin.from("social_videos").select("id").eq("id", parsed.data.videoId).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!video) return jsonError("Không tìm thấy video", 404);
  const path = coverPath(auth.workspaceId, parsed.data.videoId, randomBytes(4).toString("hex"));
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return jsonError("Không tạo được link tải ảnh lên.", 500);
  return NextResponse.json({ path, upload: data.signedUrl });
}

/** Link xem ảnh bìa đã lưu (1 giờ). */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const path = new URL(req.url).searchParams.get("path") ?? "";
  if (!COVER_PATH_RE.test(path) || !coverBelongs(path, auth.workspaceId)) return jsonError("Yêu cầu không hợp lệ", 400);
  return NextResponse.json({ url: await signedUrl(createAdminClient(), path) });
}
