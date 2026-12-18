-- Tự gia hạn gói Trả phí (chạy SAU 0046). PayOS là chuyển khoản nên KHÔNG tự trừ tiền được:
-- bật = trước hạn REMIND_DAYS ngày, Cerno tự tạo đơn kỳ tiếp và gửi link thanh toán qua email; tắt = chỉ hết hạn rồi về gói Miễn phí.
-- Tắt lúc nào cũng được, gói vẫn dùng đến hết `plan_until`. Ghi qua service role (API /api/billing/auto-renew).
alter table public.workspaces add column if not exists auto_renew boolean not null default true;
