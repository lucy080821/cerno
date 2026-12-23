import { site } from "@/lib/site";
import { clean, escapeHtml } from "./invite-email";
import type { MailMessage } from "./index";

export interface ThanksData {
  name: string | null;
  amount: number;
  orderCode: number;
  /** Hạn mới của gói; null = không hết hạn. */
  until: string | null;
}

const P = 'style="margin:0 0 16px"';

/** Thư cảm ơn chủ workspace sau khi thanh toán (song ngữ, tiếng Việt trên). Lời dùng chung cho lần đầu và các lần gia hạn. */
export function thanksMail(to: string, d: ThanksData, origin: string): MailMessage {
  const name = clean(d.name ?? "", 80);
  const amount = d.amount.toLocaleString("vi-VN");
  const day = d.until && new Date(d.until).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });
  const support = site.legal.contactEmail;
  const vi = {
    hello: `Chào ${name || "bạn"},`,
    body: [
      "Cảm ơn bạn. Từ tận đáy lòng.",
      "Chúng tôi biết bạn có rất nhiều lựa chọn, và cũng biết đồng tiền nào cũng là công sức. Việc bạn chọn dành một phần cho Cerno có ý nghĩa với chúng tôi nhiều hơn những gì một lá thư nói được.",
      "Sự ủng hộ của bạn là lý do để chúng tôi tiếp tục làm Cerno tốt hơn mỗi ngày. Chúng tôi hứa sẽ cố gắng hết sức để xứng đáng với niềm tin đó, và mong Cerno giúp bạn có thêm thời gian cho những nội dung bạn thật sự yêu thích.",
      day ? `Gói Trả phí của bạn đã sẵn sàng, dùng tới ngày ${day}.` : "Gói Trả phí của bạn đã sẵn sàng.",
    ],
    receipt: `Số tiền: ${amount}đ · Mã đơn: ${d.orderCode}`,
    cta: "Mở Cerno",
    end: `Nếu có điều gì chưa vừa ý, hay bạn mong Cerno làm được thêm điều gì, chỉ cần trả lời thư này hoặc viết tới ${support}. Chúng tôi luôn muốn lắng nghe bạn.`,
    sign: ["Với tất cả lòng biết ơn,", `Đội ngũ ${site.name}`],
  };
  const en: typeof vi = {
    hello: `Hi ${name || "there"},`,
    body: [
      "Thank you. From the bottom of our hearts.",
      "We know you have many choices, and we know how hard money is earned. That you chose to spend some of yours on Cerno means more to us than a letter can say.",
      "Your support is why we keep making Cerno better every day. We promise to do our very best to deserve your trust, and we hope Cerno gives you more time for the content you truly love making.",
      day ? `Your Paid plan is ready and active until ${day} (dd/mm/yyyy).` : "Your Paid plan is ready.",
    ],
    receipt: `Amount: ${amount} VND · Order: ${d.orderCode}`,
    cta: "Open Cerno",
    end: `If anything falls short, or there is something you wish Cerno could do, just reply to this email or write to ${support}. We always want to hear from you.`,
    sign: ["With all our gratitude,", `The ${site.name} team`],
  };
  const link = `${origin}/publish`;
  const text = (t: typeof vi) => [t.hello, ...t.body, t.receipt, `${t.cta}: ${link}`, t.end, t.sign.join("\n")].join("\n\n");
  const html = (t: typeof vi) =>
    [t.hello, ...t.body].map((x) => `<p ${P}>${escapeHtml(x)}</p>`).join("") +
    `<p style="margin:0 0 20px;padding:12px 16px;border-radius:10px;background:#f1f5f9;color:#475569;font-size:14px">${escapeHtml(t.receipt)}</p>` +
    `<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#2563eb;color:#ffffff;font-weight:bold;text-decoration:none">${t.cta}</a></p>` +
    `<p ${P}>${escapeHtml(t.end)}</p><p style="margin:0">${t.sign.map(escapeHtml).join("<br>")}</p>`;
  return {
    to,
    replyTo: support,
    subject: "Cảm ơn bạn đã ủng hộ Cerno · Thank you for supporting Cerno",
    text: `${text(vi)}\n\n—\n\nENGLISH VERSION\n\n${text(en)}`,
    html: `<div style="max-width:560px;margin:0 auto;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#0f172a">${html(vi)}<hr style="margin:32px 0;border:0;border-top:1px solid #e2e8f0"><p style="margin:0 0 16px;font-size:12px;color:#64748b">ENGLISH VERSION</p>${html(en)}</div>`,
  };
}
