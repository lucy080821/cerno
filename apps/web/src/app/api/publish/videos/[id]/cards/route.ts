import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_CARDS } from "@/lib/publish/yt-extras";
import { clipForPrompt, hasSpeech, parseTranscript } from "@/lib/publish/transcript";
import { CARDS_SYSTEM, CaptionError, LONG_TIMEOUT, callAi, cardsPrompt, extractJson, loadAiKey, promptBudget } from "@/lib/server/publish/caption-ai";
import { guard, jsonError } from "@/lib/server/publish/http";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const limiter = createRateLimiter(20, 60_000);

const Out = z.object({ cards: z.array(z.object({ atSec: z.number(), label: z.string() })).max(10) });

/** AI gợi ý mốc giờ hiện thẻ từ lời thoại đã nhận dạng (key AI của người dùng). Chưa có lời thoại → 422 để người dùng bấm "AI đọc lời thoại" trước. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const { data } = await auth.supabase.from("social_videos").select("transcript, duration_sec").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  const tr = parseTranscript((data as { transcript?: unknown } | null)?.transcript);
  if (!data) return jsonError("Không tìm thấy video", 404);
  if (!tr || !hasSpeech(tr.text || tr.segments.map((s) => s.t).join(" ")))
    return jsonError('Video chưa có lời thoại. Bấm "AI xem và nghe video" ở màn chi tiết video trước, hoặc nhập mốc thẻ bằng tay.', 422, { needInfo: true });
  let key;
  try {
    key = await loadAiKey(createAdminClient(), auth.user.id, auth.workspaceId);
  } catch (e) {
    return jsonError(e instanceof CaptionError ? e.message : "Không kiểm tra được hạn mức AI.", e instanceof CaptionError ? e.status : 500);
  }
  if (!key) return jsonError("Chưa có API key AI. Vào mục AI và thương hiệu ở trang Cài đặt để gắn key.", 409, { needKey: true });
  const duration = Math.floor(Number((data as { duration_sec?: number | null }).duration_sec) || tr.segments.at(-1)?.e || 0);
  // Mỗi câu kèm mốc giây để AI trả đúng giờ; cắt giữ đầu + cuối khi quá dài.
  const text = clipForPrompt(tr.segments.map((s) => `[${Math.floor(s.s)}s] ${s.t}`).join("\n"), promptBudget(key));
  try {
    const raw = await callAi(key, CARDS_SYSTEM, cardsPrompt(duration, text), 600, { timeout: LONG_TIMEOUT });
    const parsed = Out.safeParse(extractJson(raw));
    if (!parsed.success) return jsonError("AI trả kết quả không đọc được, thử lại nhé.", 502);
    const cards = parsed.data.cards
      .map((c) => ({ atSec: Math.round(c.atSec), label: c.label.trim().slice(0, 30) }))
      .filter((c) => c.atSec >= 0 && (!duration || c.atSec < duration))
      .sort((a, b) => a.atSec - b.atSec)
      .slice(0, MAX_CARDS);
    return NextResponse.json({ cards });
  } catch (e) {
    if (e instanceof CaptionError) return jsonError(e.message, e.status);
    return jsonError("AI không gợi ý được mốc thẻ, thử lại nhé.", 502);
  }
}
