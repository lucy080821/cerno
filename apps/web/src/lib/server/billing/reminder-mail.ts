import { PLAN_PRICE } from "@/lib/limits";

/** Email nhắc gia hạn, song ngữ như các thư khác (tiếng Việt trên, tiếng Anh dưới). */
export function reminderMail(to: string, day: string, origin: string, payUrl?: string): { to: string; subject: string; html: string; text: string } {
  const link = payUrl ?? `${origin}/upgrade`;
  const price = PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN");
  const vi = `Gói Trả phí của bạn sẽ hết hạn vào ${day}. Bạn đang bật tự gia hạn: chuyển khoản ${price}đ qua link dưới đây trước ngày đó để dùng tiếp thêm một tháng (không mất ngày nào còn lại). Không muốn gia hạn thì cứ bỏ qua, hoặc tắt tự gia hạn ở trang Gói bất cứ lúc nào; gói vẫn dùng đến hết ${day}, sau đó quay về gói Miễn phí.`;
  const en = `Your Paid plan expires on ${day}. Auto-renew is on: transfer ${price} VND through the link below before that date to get one more month (no remaining days are lost). If you do not want to renew, just ignore this, or turn auto-renew off on the Plans page any time; the plan stays active until ${day}, then returns to Free.`;
  const text = `${vi}\n\n${link}\n\n—\n\nENGLISH VERSION\n${en}\n\n${link}`;
  const html = `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${escape(vi)}</p><p><a href="${link}">${link}</a></p><hr><p style="font-family:Arial,sans-serif;font-size:13px;color:#555">English version: ${escape(en)}</p>`;
  return { to, subject: "Gia hạn gói Trả phí · Renew your Paid plan", html, text };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
