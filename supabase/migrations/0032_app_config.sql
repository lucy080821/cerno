-- 0032: Cấu hình máy chủ lưu trong DB (dự phòng cho biến môi trường của hosting).
-- Lý do: trên Hostinger, tiến trình Node.js có lúc chạy bằng một BẢN CHỤP biến môi trường cũ, không theo bảng điều khiển
-- (biến mới thêm không tới, biến đã xoá vẫn còn). Ứng dụng đọc bảng này lúc khởi động và mỗi phút một lần,
-- rồi đặt vào process.env, nên thêm/đổi khoá ở đây có hiệu lực mà không phụ thuộc hosting.
-- Chỉ service role đọc/ghi (RLS bật, KHÔNG có policy). Không bao giờ gửi xuống trình duyệt.
-- Thêm/đổi giá trị (chạy trong SQL Editor của Supabase):
--   insert into public.app_config (key, value) values ('TELEGRAM_BOT_TOKEN', '...')
--   on conflict (key) do update set value = excluded.value, updated_at = now();

create table if not exists public.app_config (
  key text primary key check (key ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  value text not null check (length(value) <= 4096),
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
