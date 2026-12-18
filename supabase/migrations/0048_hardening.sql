-- Siết quyền (chạy SAU 0047). Người dùng đăng nhập KHÔNG được tự tạo workspace qua API công khai (trước đây policy ws_insert chỉ kiểm
-- owner_id nên có thể đặt plan = 'paid'); workspace do trigger đăng ký (security definer) và service role tạo.
revoke insert on public.workspaces from anon, authenticated;
drop policy if exists ws_insert on public.workspaces;
