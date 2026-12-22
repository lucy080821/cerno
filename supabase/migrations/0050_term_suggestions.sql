-- Gợi ý thuật ngữ nghe sai do AI rà lời thoại, chờ người dùng duyệt (chạy SAU 0049). Dạng [{"wrong":"cu bơ nét","right":"Kubernetes"}].
alter table public.social_videos add column if not exists term_suggestions jsonb;
