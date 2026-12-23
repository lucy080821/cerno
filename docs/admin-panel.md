# Trang quản trị admin.cerno.cloud

Cùng một app Next.js, chỉ phục vụ ở host `admin.<tên miền gốc>` (dev: `admin.localhost:3000`). `/admin` và `/api/admin` ở host khác trả 404 (middleware).

## Bảo vệ (3 lớp)
1. Đăng nhập Supabase (cookie dùng chung `.cerno.cloud`; chưa đăng nhập thì cổng chỉ dẫn sang `cerno.cloud/login`).
2. Có dòng trong `admin_users` (role `owner|admin|support|billing|auditor|viewer` (migration 0045 thêm billing, auditor), bảng quyền ở `lib/admin/roles.ts`).
3. Phiên TOTP (AAL2, Supabase MFA), phải nhập lại sau 8 giờ (`lib/admin/mfa.ts`): lần đầu đăng ký ứng dụng xác thực (Google/Microsoft Authenticator, Authy, 1Password...), sau đó nhập mã 6 số.
Mọi API ghi kiểm quyền + cùng origin + ghi `admin_audit_log`.

## Cài đặt lần đầu
1. Chạy `supabase/migrations/0043_admin.sql`.
2. Tạo owner đầu tiên (người đó phải đã đăng nhập Cerno một lần; admin thêm SAU đó thì thêm ở tab Nhóm, chưa có tài khoản sẽ tự tạo và được mở cửa sổ đăng ký 24 giờ):
```sql
insert into public.admin_users (user_id, email, role)
select id, email, 'owner' from auth.users where email = '<email>';
```
3. Hostinger: thêm subdomain `admin` cho site hiện có; `NEXT_PUBLIC_ROOT_DOMAIN` (hoặc `NEXT_PUBLIC_SITE_URL`) phải là `cerno.cloud`.
4. Supabase → Authentication: bật MFA (TOTP) nếu chưa.
5. Tuỳ chọn: `SUPABASE_STORAGE_CAP_GB` (mặc định 1 = gói Free) và `AI_MONTHLY_BUDGET_USD` để cảnh báo.

## Mất thiết bị xác thực (xem mục Khoá thiết bị xác thực bên dưới)
```sql
delete from auth.mfa_factors where user_id = (select id from auth.users where email = '<email>');
```
Lần vào sau sẽ đăng ký lại. Mất quyền admin: chạy lại câu insert ở trên.

## Đợt dùng thử
Cài đặt → Dùng thử sửa `app_config.TRIAL_ALL_PAID_UNTIL`. Tắt = lưu `off` (không xoá dòng vì tiến trình đã nạp giá trị cũ vào bộ nhớ).

## Báo người dùng mới (migration 0049)
Cài đặt → Báo người dùng mới (quyền `signup.edit`: owner, admin) lưu `app_config.SIGNUP_NOTIFY_EMAILS` (danh sách email cách nhau dấu phẩy, hoặc `off`). Tiến trình Node quét mỗi phút (`startSignupTicker`, `lib/server/admin/signup-notify.ts`), RPC `claim_signup_notices` chia việc và bảng `signup_notices` chống gửi trùng; gửi hỏng thì thử lại sau 10 phút, trong 24 giờ. Thư song ngữ ở `lib/server/mail/signup-mail.ts`. Nguồn truy cập: cookie phiên `cerno_src` (`lib/auth/source.ts`, `SourceCapture`) → `user_metadata.signup_source` lúc tạo tài khoản. Cần `MAIL_USER`, `MAIL_APP_PASSWORD`.

## Gửi thông báo (migration 0053)
Mục Gửi thông báo (quyền `notify.edit`: owner, admin) gửi tin tới chuông trong app, bảng `announcements`; đã đọc/đã bấm ở `notification_reads`. Sửa tin không làm tin thành chưa đọc. Thu hồi gỡ tin khỏi mọi chuông và không hoàn tác được; muốn gửi lại thì tạo tin mới.

## Số liệu
RPC `admin_overview(p_days)`, `admin_workspaces(q, limit)`, `admin_find_user(email)` (chỉ service role), cache 60 giây ở `lib/server/admin/data.ts`; cảnh báo ở `lib/admin/alerts.ts`.

## Khoá thiết bị xác thực (migration 0044)
Không ai tự đăng ký được app xác thực: chỉ trong "cửa sổ đăng ký" do owner mở bằng SQL, và yếu tố TOTP được gắn cứng vào admin (`admin_users.factor_id`). Có yếu tố lạ trong tài khoản thì bị từ chối hết (`lib/admin/device.ts`).

Mở cửa sổ đăng ký 30 phút cho một admin (cũng dùng khi đổi điện thoại hoặc mất thiết bị):
```sql
delete from auth.mfa_factors where user_id = (select id from auth.users where email = '<email>');
update public.admin_users set factor_id = null, enroll_until = now() + interval '30 minutes' where email = '<email>';
```
Admin mới tải lại trang, quét QR, nhập mã; xong thiết bị tự được khoá. Quá 30 phút mà chưa đăng ký thì chạy lại câu trên.
