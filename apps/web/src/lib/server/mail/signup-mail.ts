import { fmtDateTime } from "@/lib/admin/format";
import { cleanSource } from "@/lib/auth/source";
import { effectivePlan, trialUntil } from "@/lib/plan";
import { clean, escapeHtml } from "./invite-email";

/** Một dòng của RPC `claim_signup_notices` (migration 0049). */
export interface SignupRow {
  user_id: string;
  email: string;
  name: string | null;
  provider: string | null;
  source: string | null;
  created_at: string;
  workspace_name: string | null;
  plan: string | null;
  plan_until: string | null;
  nth: number;
  today: number;
  this_month: number;
}

function planText(r: SignupRow, now: Date): string {
  const trial = trialUntil();
  if (trial && now <= trial) {
    const day = fmtDateTime(trial.toISOString()).slice(0, 10);
    return `Dùng thử gói Trả phí tới hết ${day} / Paid plan trial until the end of ${day}`;
  }
  return effectivePlan(r.plan, r.plan_until, now) === "paid" ? "Trả phí / Paid" : "Miễn phí / Free";
}

/** Thư báo admin có người dùng mới, song ngữ Việt / Anh. `adminOrigin` null (chưa cấu hình tên miền) thì không có nút mở admin. */
export function signupEmail(r: SignupRow, adminOrigin: string | null, now: Date) {
  const source = cleanSource(r.source);
  const rows: [string, string][] = [
    ["Email", r.email],
    ["Tên / Name", clean(r.name ?? "", 120) || "—"],
    ["Đăng ký lúc / Signed up at", `${fmtDateTime(r.created_at)} (giờ Việt Nam / Vietnam time)`],
    ["Cách đăng nhập / Sign-in method", r.provider === "google" ? "Google" : r.provider === "email" ? "Mã email / Email code" : (r.provider ?? "—")],
    ["Nguồn truy cập / Source", !source ? "Không rõ / Unknown" : source === "direct" ? "Vào thẳng / Direct" : source],
    ["Workspace", clean(r.workspace_name ?? "", 160) || "—"],
    ["Gói / Plan", planText(r, now)],
    ["Người dùng thứ / User number", String(r.nth)],
    ["Người mới hôm nay / New today", String(r.today)],
    ["Người mới tháng này / New this month", String(r.this_month)],
  ];
  const link = adminOrigin ? `${adminOrigin}/admin/workspaces?q=${encodeURIComponent(r.email)}` : null;
  const subject = `[Cerno] Người dùng mới / New signup: ${r.email}`;
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}${link ? `\n\nMở trong admin / Open in admin: ${link}` : ""}`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#14162b">
<h2 style="font-size:18px;margin:0 0 12px">Có người dùng mới / New signup</h2>
<table style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#5d6782;vertical-align:top">${escapeHtml(k)}</td><td style="padding:4px 0"><b>${escapeHtml(v)}</b></td></tr>`).join("")}</table>
${link ? `<p style="margin:18px 0 0"><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#2563eb;color:#ffffff;text-decoration:none">Mở trong admin / Open in admin</a></p>` : ""}
</div>`;
  return { subject, text, html };
}
