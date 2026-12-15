import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, jsonError } from "@/lib/server/publish/http";
import { PixabayError, searchBroll } from "@/lib/server/publish/pixabay";
import { createRateLimiter } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createRateLimiter(60, 60_000);

const Input = z.object({
  q: z.string().trim().min(1).max(100),
  page: z.coerce.number().int().min(1).max(20).default(1),
  lang: z.enum(["vi", "en"]).default("vi"),
  orientation: z.enum(["all", "horizontal", "vertical"]).default("all"),
  kind: z.enum(["video", "image"]).default("video"),
});

/** Tìm video B-roll hoặc ảnh trên Pixabay (khoá API chỉ ở máy chủ). Cần đăng nhập. */
export async function GET(req: Request) {
  const auth = await guard(req, { limiter });
  if (auth instanceof NextResponse) return auth;
  const sp = new URL(req.url).searchParams;
  const parsed = Input.safeParse(Object.fromEntries(sp));
  if (!parsed.success) return jsonError("Hãy nhập từ khoá tìm kiếm.", 400);
  try {
    const r = await searchBroll(parsed.data.q, parsed.data.page, parsed.data.lang, parsed.data.orientation, fetch, parsed.data.kind);
    return NextResponse.json(r, { headers: { "cache-control": "private, max-age=600" } });
  } catch (e) {
    if (e instanceof PixabayError) return jsonError(e.message, e.status);
    return jsonError("Không tìm được B-roll, thử lại sau.", 502);
  }
}
