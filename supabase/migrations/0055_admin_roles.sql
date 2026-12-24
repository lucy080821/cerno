-- Thêm hai vai trò admin: marketing (gửi thông báo cho người dùng) và tech (theo dõi hạ tầng, Claude API). Chạy SAU 0054.
-- Quyền của từng vai trò nằm ở mã (apps/web/src/lib/admin/roles.ts), chỉnh được ở Cài đặt → Phân quyền.
alter table public.admin_users drop constraint if exists admin_users_role_check;
alter table public.admin_users add constraint admin_users_role_check
  check (role in ('owner', 'admin', 'support', 'billing', 'marketing', 'tech', 'auditor', 'analyst', 'viewer'));
