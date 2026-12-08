import { createElement } from "react";
import type { DialogApi } from "@/components/ui/DialogProvider";
import { PlanCta } from "@/components/upgrade/PlanCta";

/** Trang so sánh gói + liên hệ nâng cấp (chưa có thanh toán trực tuyến). */
export const UPGRADE_PATH = "/upgrade";

/**
 * Hộp thoại khi chạm giới hạn của gói: nói rõ giới hạn, cho thấy gói Trả phí mở thêm gì, khuyên dùng thử gói Miễn phí
 * trước, và có nút xem gói trả phí (mở tab mới để không làm mất biểu mẫu đang nhập).
 */
export async function showPlanLimit(dialog: DialogApi, message: string): Promise<void> {
  const go = await dialog.confirm({
    title: "Đã chạm giới hạn của gói",
    // `message` là thông báo giới hạn đã có bản dịch; các chữ cố định của PlanCta có bản dịch riêng.
    message: createElement(PlanCta, { message }),
    wide: true,
    confirmText: "Xem gói trả phí",
    cancelText: "Để sau",
  });
  if (go) window.open(UPGRADE_PATH, "_blank", "noopener");
}
