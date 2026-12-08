import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizeEmail } from "@/lib/embed/email";
import { clientIp, createRateLimiter } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const perIp = createRateLimiter(10, 60 * 60 * 1000);
const perEmail = createRateLimiter(5, 60 * 60 * 1000);
/** Trần chung cho cả máy chủ, để không ai dùng form này gửi thư hàng loạt tới email người khác. */
const global = createRateLimiter(300, 60 * 60 * 1000);

/**
 * Gửi mã đăng nhập 6 số tới email. Ai cũng dùng được: email chưa có tài khoản thì Supabase tạo tài khoản mới
 * (trigger DB tạo workspace cá nhân như khi đăng nhập Google). Việc kiểm tra mã làm ở trình duyệt (supabase.auth.verifyOtp).
 * Cùng email với tài khoản Google thì Supabase gộp về MỘT người dùng.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? normalizeEmail(body.email) : null;
  if (!email) return NextResponse.json({ error: "Email không hợp lệ." }, { status: 400 });
  if (perIp(clientIp(req)) || perEmail(email) || global("all")) {
    return NextResponse.json({ error: "Bạn thử quá nhiều lần. Hãy đợi một lúc rồi thử lại." }, { status: 429 });
  }

  try {
    const { error } = await (await createClient()).auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) {
      console.error("Sign-in code send failed:", error.message);
      const limited = error.status === 429 || /rate limit|security purposes/i.test(error.message);
      return NextResponse.json(
        { error: limited ? "Bạn thử quá nhiều lần. Hãy đợi một lúc rồi thử lại." : "Không gửi được mã. Thử lại nhé." },
        { status: limited ? 429 : 502 },
      );
    }
  } catch (e) {
    console.error("Sign-in code error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Không gửi được mã. Thử lại nhé." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
