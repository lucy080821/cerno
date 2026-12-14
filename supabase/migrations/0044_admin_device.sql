-- Khoá thiết bị xác thực của admin: chỉ đăng ký được trong "cửa sổ đăng ký" do chủ sở hữu mở bằng SQL, và yếu tố TOTP được gắn cứng vào admin.
-- Ngăn kẻ có phiên đăng nhập của admin tự thêm ứng dụng xác thực của riêng mình.
alter table public.admin_users add column if not exists factor_id text;
alter table public.admin_users add column if not exists enroll_until timestamptz;
