-- Mục "Góp ý" ở trang quản trị (chạy SAU 0057): lưu thêm tên người gửi và ảnh đính kèm.
alter table public.feedback
  -- Như email: chỉ lưu khi người gửi cho phép liên hệ lại.
  add column if not exists name text check (length(name) <= 120),
  -- Đường dẫn trong bucket `feedback-images`; cron xoá file và làm rỗng sau 180 ngày (FEEDBACK_IMAGE_DAYS).
  add column if not exists images text[] not null default '{}' check (cardinality(images) <= 10);

-- Bucket riêng tư, KHÔNG có policy: chỉ service role đọc/ghi, admin xem bằng link có chữ ký.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-images', 'feedback-images', false, 2097152, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
