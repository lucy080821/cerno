import type { Overview } from "./types";
import { fmtBytes, fmtNum, fmtUsd } from "./format";

export interface AdminAlert { tone: "bad" | "warn" | "ok"; text: string }

export interface AlertContext {
  /** Số ngày dùng thử còn lại (null = đang tắt). */
  trialDaysLeft: number | null;
  /** Trần dung lượng Storage của gói Supabase hiện tại (byte). */
  storageCapBytes: number;
  /** Ngân sách AI tháng (USD), 0 = không đặt. */
  aiBudgetUsd: number;
}

/** Các điều cần chú ý ngay, rút từ số liệu (hàm thuần, có test). Danh sách rỗng = mọi thứ ổn. */
export function buildAlerts(o: Overview, ctx: AlertContext): AdminAlert[] {
  const out: AdminAlert[] = [];
  const u = o.usage;
  if (u.stuck > 0) out.push({ tone: "bad", text: `${fmtNum(u.stuck)} bài kẹt ở trạng thái đang đăng/xử lý quá 3 giờ. Kiểm tra cron /api/cron/publish và token nền tảng.` });
  if (u.overdue > 0) out.push({ tone: "bad", text: `${fmtNum(u.overdue)} bài đã quá giờ hẹn hơn 15 phút mà chưa được đăng. Cron đăng bài có thể đang không chạy.` });
  if (u.failed_7d > 0) out.push({ tone: "warn", text: `${fmtNum(u.failed_7d)} bài đăng lỗi trong 7 ngày qua (xem tab Sử dụng sản phẩm để biết lỗi gần nhất).` });
  const cap = ctx.storageCapBytes;
  if (cap > 0) {
    const p = o.infra.bucket_bytes / cap;
    if (p >= 0.9) out.push({ tone: "bad", text: `Storage đã dùng ${Math.round(p * 100)}% trần ${fmtBytes(cap)}. Người dùng sắp không tải lên được: nâng gói Supabase ngay.` });
    else if (p >= 0.7) out.push({ tone: "warn", text: `Storage đã dùng ${Math.round(p * 100)}% trần ${fmtBytes(cap)}. Nên nâng gói Supabase trước khi mở rộng người dùng.` });
  }
  if (ctx.aiBudgetUsd > 0) {
    const p = o.ai.cost_micro_month / 1_000_000 / ctx.aiBudgetUsd;
    if (p >= 1) out.push({ tone: "bad", text: `Chi phí AI tháng này ${fmtUsd(o.ai.cost_micro_month)} đã vượt ngân sách $${ctx.aiBudgetUsd}.` });
    else if (p >= 0.8) out.push({ tone: "warn", text: `Chi phí AI tháng này đã dùng ${Math.round(p * 100)}% ngân sách $${ctx.aiBudgetUsd}.` });
  }
  if (o.workspaces.expiring_7d > 0) out.push({ tone: "warn", text: `${fmtNum(o.workspaces.expiring_7d)} workspace Trả phí hết hạn trong 7 ngày tới (cơ hội gia hạn).` });
  const revoked = o.infra.connections.filter((c) => c.revoked > 0);
  if (revoked.length) out.push({ tone: "warn", text: `Có kết nối bị thu hồi/hết hạn: ${revoked.map((c) => `${c.provider} (${c.revoked})`).join(", ")}.` });
  if (o.infra.notify_failed_7d > 0) out.push({ tone: "warn", text: `${fmtNum(o.infra.notify_failed_7d)} thông báo/email gửi lỗi trong 7 ngày qua.` });
  if (ctx.trialDaysLeft !== null) {
    out.push({
      tone: ctx.trialDaysLeft <= 7 ? "warn" : "ok",
      text: ctx.trialDaysLeft === 0 ? "Đợt dùng thử mọi workspace kết thúc HÔM NAY." : `Đang dùng thử miễn phí gói Trả phí cho mọi workspace, còn ${ctx.trialDaysLeft} ngày. Doanh thu từ nâng gói sẽ thấp cho tới khi hết đợt.`,
    });
  }
  if (o.revenue.pending_orders > 0) out.push({ tone: "ok", text: `${fmtNum(o.revenue.pending_orders)} đơn đang chờ thanh toán (tạo trong 2 ngày qua).` });
  return out;
}
