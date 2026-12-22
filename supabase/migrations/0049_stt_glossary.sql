-- Từ điển thuật ngữ của người dùng để sửa lời thoại sau khi nhận dạng (chạy SAU 0048). Mỗi dòng "Đúng" hoặc "sai1, sai2 => Đúng".
alter table public.social_ai_prefs add column if not exists glossary text not null default '';
