# Trang quản trị admin.cerno.cloud

Cùng một app Next.js, chỉ phục vụ ở host `admin.<tên miền gốc>` (dev: `admin.localhost:3000`). `/admin` và `/api/admin` ở host khác trả 404 (middleware).

## Bảo vệ (3 lớp)
1. Đăng nhập Supabase (cookie dùng chung `.cerno.cloud`; chưa đăng nhập thì cổng chỉ dẫn sang `cerno.cloud/login`).
2. Có dòng trong `admin_users` (role `owner|admin|support|viewer`, bảng quyền ở `lib/admin/roles.ts`).
3. Phiên TOTP (AAL2, Supabase MFA), phải nhập lại sau 8 giờ (`lib/admin/mfa.ts`): lần đầu đăng ký ứng dụng xác thực (Google/Microsoft Authenticator, Authy, 1Password...), sau đó nhập mã 6 số.
Mọi API ghi kiểm quyền + cùng origin + ghi `admin_audit_log`.

## Cài đặt lần đầu
1. Chạy `supabase/migrations/0043_admin.sql`.
2. Tạo owner đầu tiên (người đó phải đã đăng nhập Cerno một lần):
```sql
insert into public.admin_users (user_id, email, role)
select id, email, 'owner' from auth.users where email = '<email>';
```
3. Hostinger: thêm subdomain `admin` cho site hiện có; `NEXT_PUBLIC_ROOT_DOMAIN` (hoặc `NEXT_PUBLIC_SITE_URL`) phải là `cerno.cloud`.
4. Supabase → Authentication: bật MFA (TOTP) nếu chưa.
5. Tuỳ chọn: `SUPABASE_STORAGE_CAP_GB` (mặc định 1 = gói Free) và `AI_MONTHLY_BUDGET_USD` để cảnh báo.

## Mất thiết bị xác thực (khôi phục bằng SQL)
```sql
delete from auth.mfa_factors where user_id = (select id from auth.users where email = '<email>');
```
Lần vào sau sẽ đăng ký lại. Mất quyền admin: chạy lại câu insert ở trên.

## Đợt dùng thử
Cài đặt → Dùng thử sửa `app_config.TRIAL_ALL_PAID_UNTIL`. Tắt = lưu `off` (không xoá dòng vì tiến trình đã nạp giá trị cũ vào bộ nhớ).

## Số liệu
RPC `admin_overview(p_days)`, `admin_workspaces(q, limit)`, `admin_find_user(email)` (chỉ service role), cache 60 giây ở `lib/server/admin/data.ts`; cảnh báo ở `lib/admin/alerts.ts`.
