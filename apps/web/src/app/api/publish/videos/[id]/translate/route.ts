import { NextResponse } from "next/server";
import { z } from "zod";
import { featureViolation } from "@/lib/plan";
import { MAX_SUB_CHARS, MAX_SUB_LINES, SUB_LANGS, type SubLang } from "@/lib/publish/subtitles";
import { CaptionError, loadAiKey } from "@/lib/server/publish/caption-ai";
import { translateLines } from "@/lib/server/publish/creator-ai";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { planForWorkspace } from "@/lib/server/plan";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const limiter = createRateLimiter(20, 3_600_000);
const Input = z.object({ to: z.enum(Object.keys(SUB_LANGS) as [SubLang, ...SubLang[]]), lines: z.array(z.string().min(1).max(MAX_SUB_CHARS)).min(1).max(MAX_SUB_LINES) });

/** Dịch các dòng phụ đề đang mở trong trình chỉnh phụ đề (gói Trả phí). Không lưu: người dùng xem lại rồi mới bấm lưu. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const v = featureViolation(await planForWorkspace(auth.workspaceId), "translateSubs");
  if (v) return jsonError(v.message, 403, { code: v.code });
  const p = Input.safeParse(await readJson(req, 1024 * 1024));
  if (!p.success) return jsonError("Phụ đề không hợp lệ", 400);
  const { data } = await auth.supabase.from("social_videos").select("id").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!data) return jsonError("Không tìm thấy video", 404);
  try {
    const key = await loadAiKey(createAdminClient(), auth.user.id, auth.workspaceId);
    if (!key) return jsonError("Chưa có API key AI. Vào mục AI và thương hiệu ở trang Cài đặt để gắn key.", 409, { needKey: true });
    return NextResponse.json({ lines: await translateLines(key, p.data.lines, p.data.to) });
  } catch (e) {
    return e instanceof CaptionError ? jsonError(e.message, e.status) : jsonError("Chưa dịch được phụ đề, thử lại nhé.", 502);
  }
}
