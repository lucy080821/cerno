-- AI xem khung hình của video (vision): đoạn mô tả hình ảnh do AI soạn, dùng cho bước viết hook/caption (chạy SAU 0038).
-- Chỉ lưu đoạn CHỮ mô tả; bản thân khung hình KHÔNG được lưu. Người dùng không ghi trực tiếp cột này (chỉ service role).

alter table public.social_videos
  add column if not exists visual_summary text check (visual_summary is null or length(visual_summary) <= 4000);
