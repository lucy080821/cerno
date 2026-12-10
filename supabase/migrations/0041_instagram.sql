-- Đăng bài: thêm Instagram (Reels + ảnh, tài khoản chuyên nghiệp, đăng nhập bằng Instagram) (chạy SAU 0040).
-- Kết nối lưu ở oauth_connections với provider 'instagram' (không cần đổi bảng). Video dài lên Facebook/YouTube không cần cột mới:
-- dạng đăng (Reels/Shorts hay video thường) do Cerno tự nhận diện từ duration_sec + width/height đã có.

alter table public.social_posts drop constraint if exists social_posts_platform_check;
alter table public.social_posts
  add constraint social_posts_platform_check check (platform in ('facebook', 'youtube', 'tiktok', 'instagram', 'linkedin'));
