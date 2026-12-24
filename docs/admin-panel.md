# Trang quản trị admin.cerno.cloud

Cùng một app Next.js, chỉ phục vụ ở host `admin.<tên miền gốc>` (dev: `admin.localhost:3000`). `/admin` và `/api/admin` ở host khác trả 404 (middleware).

## Bảo vệ (3 lớp)
1. Đăng nhập Supabase (cookie dùng chung `.cerno.cloud`; chưa đăng nhập thì `LoginCard` hiện ngay tại `admin.cerno.cloud`: mã email hoặc Google, không phải qua cerno.cloud trước; ở host admin `/api/auth/otp` không tạo tài khoản mới. Google quay về `cerno.cloud/auth/callback` rồi được đưa lại trang quản trị nhờ cookie `cerno_next=/admin`).
2. Có dòng trong `admin_users` (role `owner|admin|support|billing|marketing|tech|auditor|analyst|viewer` (migration 0045 thêm billing, auditor; 0054 thêm analyst; 0055 thêm marketing, tech), quyền xem mục Phân quyền).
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

## Báo dung lượng 70 GB và 90 GB (không migration)
Cron `/api/cron/reports` (30 phút) đo bucket `social-videos` và gửi một thư cho mỗi mốc tới admin vai trò owner, tech, analyst (`lib/server/admin/storage-alert.ts`). Mốc đã báo lưu ở `app_config.STORAGE_ALERT_LEVEL`; dung lượng tụt dưới mốc 5 GB thì mốc đó được báo lại. Gửi hỏng thì lượt sau thử lại. Mốc cố định trong mã, tính theo 100 GB của gói Pro, không theo `SUPABASE_STORAGE_CAP_GB`. Cần `MAIL_USER`, `MAIL_APP_PASSWORD`.

## Gửi thông báo (migration 0053)
Mục Gửi thông báo (quyền `notify.edit`: owner, admin) gửi tin tới chuông trong app, bảng `announcements`; đã đọc/đã bấm ở `notification_reads`. Sửa tin không làm tin thành chưa đọc. Thu hồi gỡ tin khỏi mọi chuông và không hoàn tác được; muốn gửi lại thì tạo tin mới.

## Góp ý của khách (migration 0058)
`/admin/feedback` (quyền `feedback.view`: owner, admin, support) hiện nguyên văn góp ý, số sao, ảnh, trang gửi và trạng thái Mới/Đã đọc/Đã xử lý; đổi trạng thái có ghi nhật ký. Nút "Trả lời bằng Gmail" chỉ mở Gmail soạn sẵn, Cerno không lưu thư trả lời.
- Người gửi bỏ tích "Cho phép Cerno trả lời" thì trang ghi Ẩn danh. Bảng vẫn có `user_id`, `workspace_id` (để xoá theo tài khoản): KHÔNG đưa hai cột này ra trang.
- Ảnh ở bucket riêng tư `feedback-images` (`<mã góp ý>/<số>.jpg`), xem bằng link 1 giờ. Cron `/api/cron/reports` xoá ảnh sau `FEEDBACK_IMAGE_DAYS` = 180 ngày, giữ chữ. Xoá tài khoản thì xoá ảnh, tên, email của góp ý.
- "Xuất Excel" (`/api/admin/feedback/export`) tải mọi góp ý theo bộ lọc đang chọn, tối đa 20.000 dòng, không gồm ảnh; có ghi nhật ký.
- Góp ý vẫn được gửi email như cũ. Góp ý trước 0058 (nếu có) không có tên và ảnh.

## Phân quyền theo vai trò
Cài đặt → Phân quyền (`PermissionMatrix`, `PUT /api/admin/permissions`): bảng tính năng × vai trò. Ai có `settings.view` cũng xem được, chỉ owner sửa được.
- Danh sách quyền và mặc định: `FEATURES` ở `lib/admin/roles.ts`. Chỉ các ô KHÁC mặc định được lưu ở `app_config.ADMIN_ROLE_PERMS` (JSON), nên thêm quyền mới thì vai trò cũ nhận đúng mặc định. "owner, admin..." ghi ở các mục khác của tài liệu này là mặc định.
- Owner luôn đủ quyền; `team.manage` không cấp được cho vai trò khác (có nó là tự nâng quyền được).
- `getAdminState` đọc lại DB mỗi lượt nên tắt là mất quyền ngay ở yêu cầu kế tiếp. Không đọc được hoặc JSON hỏng thì mọi vai trò trừ owner bị khoá; owner lưu lại bảng là xong, hoặc `delete from app_config where key = 'ADMIN_ROLE_PERMS';` để về mặc định.
- Thêm trang hoặc nút mới: thêm một dòng vào `FEATURES` (và `lib/admin/nav.ts` nếu là trang), rồi chặn bằng `adminFor`/`adminApi`.

## Truy vấn SQL và vai trò analyst (migration 0054)
`/admin/sql` (quyền `sql.run`: owner, analyst). Analyst CHỈ thấy trang này và Báo cáo phân tích vì các trang khác hiện email và tên workspace; `/admin` tự chuyển sang đây.
- **Cô lập nằm ở Postgres, không ở mã**: RPC `admin_run_sql` thuộc sở hữu role `analyst_ro`, chỉ có quyền SELECT trên các view của schema `analytics` (đã che). Chỉ đọc, một câu mỗi lần, tối đa 15 giây, 5.000 dòng hoặc 4 MB, giờ Việt Nam. Mỗi lần chạy bị hoàn tác để `set_config` không dính lại kết nối dùng chung.
- **Mở thêm dữ liệu** = thêm cột/view vào schema `analytics` bằng migration mới rồi `grant select ... to analyst_ro`. KHÔNG cấp quyền thẳng trên bảng `public`. Không đưa ra email thật, tên workspace/kênh/tài khoản, tiêu đề, caption, lời thoại, chat, nội dung góp ý, token.
- **Nhật ký**: `admin_sql_runs` ghi trước khi chạy (không ghi được thì không chạy); owner thấy của mọi người, analyst thấy của mình. Xuất CSV/Excel và xoá truy vấn đã lưu vào `admin_audit_log`. Truy vấn đã lưu (`admin_sql_queries`) cả nhóm xem được, chỉ người tạo hoặc owner sửa/xoá.
- **Tab Quan hệ**: sơ đồ nối các bảng, bấm một đường nối thì mở sẵn câu JOIN. View không có khoá ngoại nên quan hệ, mô tả bảng và vị trí khai báo ở `lib/admin/relations.ts`; thêm view thì thêm vào đó (test đối chiếu với migration 0054).

## Báo cáo phân tích cho DA và BA
`/admin/reports/<id>` (quyền `report.view`: mọi vai trò): phễu kích hoạt, giữ chân, biến động doanh thu, mức dùng tính năng, chất lượng đăng bài, khách hàng, từ điển chỉ số. Không cần migration: mỗi khối là một câu SQL trong `lib/admin/reports.ts`, chạy qua cùng RPC `admin_run_sql` nên chỉ thấy dữ liệu đã che; nhớ 60 giây. Người có `sql.run` bấm "Mở trong SQL" để sửa tiếp hoặc xuất CSV/Excel.
- Thêm báo cáo = thêm một phần tử vào `REPORTS` + bản dịch ở `en/admin.ts`. Đổi cách tính thì sửa cả `METRICS` (từ điển chỉ số).
- Số liệu lấy từ dữ liệu đang có: video, kết nối đã xoá không còn được tính. Tài khoản nội bộ vẫn nằm trong số liệu.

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
