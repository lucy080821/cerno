-- Báo cáo định kỳ theo SUBDOMAIN (chạy SAU 0027).
-- Đăng ký báo cáo theo workspace (dashboard_id null) nay ghi subdomain đặt nó: null hoặc 'ecom' = báo cáo bán hàng (như trước),
-- 'ad' / 'social' / 'digital' = báo cáo dựng từ mẫu của subdomain trên các nguồn quảng cáo / mạng xã hội / website của workspace.
-- Cron (claim_due_reports trả `setof report_subscriptions`) tự nhận cột mới, không cần sửa hàm.

alter table public.report_subscriptions
  add column if not exists vertical text
  check (vertical is null or vertical in ('ecom', 'ad', 'social', 'digital'));

grant insert (vertical) on public.report_subscriptions to authenticated;
grant update (vertical) on public.report_subscriptions to authenticated;
