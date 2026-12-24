import { NextResponse } from "next/server";
import { hasSpeech, parseTranscript, plainText } from "@/lib/publish/transcript";
import { CaptionError, loadAiKey } from "@/lib/server/publish/caption-ai";
import { writeChapters } from "@/lib/server/publish/creator-ai";
import { guard, jsonError } from "@/lib/server/publish/http";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const limiter = createRateLimiter(20, 3_600_000);

/** AI chia mục lục YouTube từ lời thoại đã nhận dạng. `heardTo` = giây cuối AI nghe được, để giao diện báo khi mới nghe phần đầu. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const { data } = await auth.supabase.from("social_videos").select("title, transcript, duration_sec").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!data) return jsonError("Không tìm thấy video", 404);
  const tr = parseTranscript(data.transcript);
  if (!tr || !hasSpeech(plainText(tr))) return jsonError("Video chưa có lời thoại. Hãy để AI nghe video trước.", 422, { needInfo: true });
  try {
    const key = await loadAiKey(createAdminClient(), auth.user.id, auth.workspaceId);
    if (!key) return jsonError("Chưa có API key AI. Vào mục AI và thương hiệu ở trang Cài đặt để gắn key.", 409, { needKey: true });
    const heardTo = tr.segments.at(-1)?.e ?? 0;
    const chapters = await writeChapters(key, { title: String(data.title ?? ""), duration: Number(data.duration_sec) || heardTo, segments: tr.segments });
    return NextResponse.json({ chapters, heardTo });
  } catch (e) {
    return e instanceof CaptionError ? jsonError(e.message, e.status) : jsonError("AI chưa chia được mục lục cho video này.", 502);
  }
}
