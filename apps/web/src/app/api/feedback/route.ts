import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/server/session-user";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { membershipOf } from "@/lib/server/profit";
import { sendMail } from "@/lib/server/mail";
import { FeedbackInput, cleanPage, feedbackEmail } from "@/lib/feedback/feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limited = createRateLimiter(5, 10 * 60_000);

/** Nơi nhận thư báo góp ý mới: FEEDBACK_EMAIL, không có thì email liên hệ của trang, không có nữa thì info@cerno.cloud. */
function inbox(): string | null {
  const to = process.env.FEEDBACK_EMAIL || process.env.NEXT_PUBLIC_CONTACT_EMAIL || "info@cerno.cloud";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ? to : null;
}

/**
 * Nhận góp ý từ nút "Góp ý" ở thanh trên cùng. Lưu vào bảng `feedback` (migration 0035) và gửi thư báo cho chủ Cerno;
 * chỉ cần MỘT trong hai thành công là coi như đã nhận (chưa chạy migration thì vẫn nhận được qua email).
 */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 403 });
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("response" in auth) return auth.response;
  if (limited(auth.user.id)) return NextResponse.json({ error: "Bạn gửi hơi nhiều, thử lại sau ít phút nhé." }, { status: 429 });

  const parsed = FeedbackInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nội dung góp ý không hợp lệ" }, { status: 400 });
  const f = parsed.data;
  const user = auth.user;
  const email = f.contact === false ? null : (user.email ?? null);
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = f.contact === false ? null : String(meta.full_name ?? meta.name ?? "").slice(0, 120) || null;
  const page = cleanPage(f.page);
  const member = await membershipOf(supabase, user.id).catch(() => null);

  let stored = false;
  try {
    const { error } = await createAdminClient().from("feedback").insert({
      user_id: user.id,
      email,
      workspace_id: member?.workspaceId ?? null,
      kind: f.kind,
      rating: f.rating ?? null,
      message: f.message,
      page,
    });
    if (error) console.error("[api/feedback] lưu", error.code, error.message);
    else stored = true;
  } catch (e) {
    console.error("[api/feedback] lưu", e instanceof Error ? e.message : e);
  }

  let mailed = false;
  const to = inbox();
  if (to) {
    const m = feedbackEmail({ kind: f.kind, rating: f.rating, message: f.message, page, email, name });
    const res = await sendMail({ to, subject: m.subject, html: m.html, text: m.text, replyTo: email ?? undefined }).catch(() => null);
    mailed = !!res?.ok;
  }

  if (!stored && !mailed) return NextResponse.json({ error: "Chưa gửi được góp ý, bạn thử lại sau ít phút nhé." }, { status: 503 });
  return NextResponse.json({ ok: true });
}
