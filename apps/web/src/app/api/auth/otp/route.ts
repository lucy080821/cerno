import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAdminHost } from "@/lib/admin/host";
import { configuredRootDomain } from "@/lib/verticals/registry";
import { SOURCE_COOKIE, cleanSource } from "@/lib/auth/source";
import { normalizeEmail } from "@/lib/embed/email";
import { clientIp, createRateLimiter } from "@/lib/server/rate-limit";
import { readJson } from "@/lib/server/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const perIp = createRateLimiter(10, 60 * 60 * 1000);
const perEmail = createRateLimiter(5, 60 * 60 * 1000);
/** Trần chung cho cả máy chủ, để không ai dùng form này gửi thư hàng loạt tới email người khác. */
const global = createRateLimiter(300, 60 * 60 * 1000);

/**
 * Gửi mã đăng nhập 6 số tới email. Ai cũng dùng được: email chưa có tài khoản thì Supabase tạo tài khoản mới
 * (trigger DB tạo workspace cá nhân như khi đăng nhập Google). Việc kiểm tra mã làm ở trình duyệt (supabase.auth.verifyOtp).
 * Riêng ở host admin thì KHÔNG tạo tài khoản mới, và email lạ vẫn nhận câu trả lời như thường để không dò được ai có tài khoản.
 * Cùng email với tài khoản Google thì Supabase gộp về MỘT người dùng.
 */
export async function POST(req: NextRequest) {
  const body = (await readJson(req)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? normalizeEmail(body.email) : null;
  if (!email) return NextResponse.json({ error: "Email không hợp lệ." }, { status: 400 });
  if (perIp(clientIp(req)) || perEmail(email) || global("all")) {
    return NextResponse.json({ error: "Bạn thử quá nhiều lần. Hãy đợi một lúc rồi thử lại." }, { status: 429 });
  }

  try {
    const onAdmin = isAdminHost(req.headers.get("x-forwarded-host") ?? req.headers.get("host"), configuredRootDomain());
    // `data` chỉ được Supabase ghi khi tạo tài khoản mới; tài khoản đã có giữ nguyên.
    const source = cleanSource(req.cookies.get(SOURCE_COOKIE)?.value);
    const { error } = await (await createClient()).auth.signInWithOtp({ email, options: { shouldCreateUser: !onAdmin, ...(source ? { data: { signup_source: source } } : {}) } });
    if (error && !(onAdmin && error.code === "otp_disabled")) {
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
