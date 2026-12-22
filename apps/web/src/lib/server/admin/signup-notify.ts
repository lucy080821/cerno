import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SIGNUP_NOTIFY_KEY, signupEmails } from "@/lib/admin/signup-notify";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { mailConfigured, sendMail } from "@/lib/server/mail";
import { signupEmail, type SignupRow } from "@/lib/server/mail/signup-mail";
import { createAdminClient } from "@/lib/supabase/admin";
import { configuredRootDomain } from "@/lib/verticals/registry";

/** Gửi thư cho từng người mới vừa nhận từ DB. Gửi hỏng thì không đánh dấu, DB cho nhận lại sau 10 phút (trong 24 giờ). */
export async function sendSignupNotices(db: SupabaseClient, to: string[], send: typeof sendMail, now: Date): Promise<number> {
  const { data, error } = await db.rpc("claim_signup_notices");
  if (error) {
    console.warn("[signup-notify] claim_signup_notices:", error.message);
    return 0;
  }
  const root = configuredRootDomain();
  let sent = 0;
  for (const r of (data ?? []) as SignupRow[]) {
    const res = await send({ to: to.join(", "), ...signupEmail(r, root ? `https://admin.${root}` : null, now) });
    if (!res.ok) continue;
    sent++;
    const { error: e } = await db.from("signup_notices").update({ sent_at: new Date().toISOString() }).eq("user_id", r.user_id);
    if (e) console.warn("[signup-notify] sent_at:", e.message);
  }
  return sent;
}

const g = globalThis as { __cernoSignupTicker?: ReturnType<typeof setInterval> };

/** Mỗi phút tìm người dùng mới để báo admin (gọi một lần khi máy chủ khởi động). Chạy nhiều tiến trình không gửi trùng: DB chia việc. */
export function startSignupTicker() {
  if (g.__cernoSignupTicker) return;
  const tick = async () => {
    await ensureRuntimeConfig();
    const to = signupEmails(process.env[SIGNUP_NOTIFY_KEY]);
    if (to.length && mailConfigured()) await sendSignupNotices(createAdminClient(), to, sendMail, new Date());
  };
  g.__cernoSignupTicker = setInterval(() => void tick().catch((e) => console.warn("[signup-notify]", e instanceof Error ? e.message : "error")), 60_000);
  g.__cernoSignupTicker.unref?.();
}
