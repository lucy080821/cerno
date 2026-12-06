import { PLAN_PRICE } from "@/lib/limits";

/** Email nhắc gia hạn, song ngữ như các thư khác (tiếng Việt trên, tiếng Anh dưới). */
export function reminderMail(to: string, day: string, origin: string): { to: string; subject: string; html: string; text: string } {
  const link = `${origin}/upgrade`;
  const vi = `Gói Trả phí của cửa hàng bạn sẽ hết hạn vào ${day}. Gia hạn ${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")}đ để giữ các báo cáo, cảnh báo và giới hạn Trả phí. Nếu không gia hạn, cửa hàng sẽ quay về gói Miễn phí.`;
  const en = `Your Paid plan expires on ${day}. Renew for ${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")} VND to keep your reports, alerts and Paid limits. Otherwise the store returns to the Free plan.`;
  const text = `${vi}\n\n${link}\n\n—\n\nENGLISH VERSION\n${en}\n\n${link}`;
  const html = `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${escape(vi)}</p><p><a href="${link}">${link}</a></p><hr><p style="font-family:Arial,sans-serif;font-size:13px;color:#555">English version: ${escape(en)}</p>`;
  return { to, subject: "Gói Trả phí sắp hết hạn · Paid plan expiring soon", html, text };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
