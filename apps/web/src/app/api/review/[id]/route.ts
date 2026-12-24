import { NextResponse, after } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/account-utils";
import { MAX_REVIEW_COMMENT } from "@/lib/publish/review";
import { jsonError, readJson } from "@/lib/server/publish/http";
import { decideReview, finishApproval } from "@/lib/server/publish/reviews";
import { clientIp, createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const limiter = createRateLimiter(20, 60_000);
const Input = z
  .object({ decision: z.enum(["approve", "changes"]), comment: z.string().trim().max(MAX_REVIEW_COMMENT).default(""), hash: z.string().length(64) })
  .refine((d) => d.decision === "approve" || d.comment, "Hãy ghi điều cần sửa.");

/** CÔNG KHAI: khách bấm Duyệt hoặc Yêu cầu sửa ở /review/<id>. Mã trong link là quyền duy nhất, chỉ mở đúng một lần gửi duyệt. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return jsonError("Yêu cầu không hợp lệ", 403);
  if (limiter(clientIp(req))) return jsonError("Bạn thao tác hơi nhanh, thử lại sau ít phút nhé.", 429);
  const { id } = await params;
  const parsed = Input.safeParse(await readJson(req));
  if (!z.string().uuid().safeParse(id).success || !parsed.success) return jsonError(parsed.error?.issues[0]?.message ?? "Yêu cầu không hợp lệ", 400);
  try {
    const admin = createAdminClient();
    const r = await decideReview(admin, id, parsed.data);
    if (r.ids.length) after(() => finishApproval(admin, r.ids).catch((e) => console.error("[review] schedule:", e instanceof Error ? e.message : e)));
    if (!r.done) return jsonError("Link này không còn hiệu lực hoặc bài vừa được sửa. Hãy tải lại trang.", 409);
    return NextResponse.json({ state: r.state });
  } catch (e) {
    console.error("[api/review]", e instanceof Error ? e.message : e);
    return jsonError("Chưa gửi được, thử lại nhé.", 500);
  }
}
