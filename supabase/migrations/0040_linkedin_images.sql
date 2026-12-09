-- Đăng bài: thêm LinkedIn (trang cá nhân) và thư viện ẢNH riêng với thư viện video (chạy SAU 0039).
-- - social_videos.kind: 'video' | 'image'. Ảnh dùng chung bảng, bài đăng, lịch và luồng đăng với video; giao diện tách hai thư viện.
-- - Giới hạn 500 video VÀ 500 ảnh mỗi workspace (đếm riêng từng loại).
-- - social_posts.platform nhận thêm 'linkedin'.
-- Ảnh lưu ở bucket social-videos dạng JPEG (trình duyệt luôn đổi sang JPEG trước khi tải lên, nên không cần mở thêm loại file).

alter table public.social_videos
  add column if not exists kind text not null default 'video' check (kind in ('video', 'image'));
create index if not exists social_videos_ws_kind on public.social_videos (workspace_id, kind, created_at desc);

create or replace function public.limit_social_videos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.social_videos where workspace_id = new.workspace_id and kind = coalesce(new.kind, 'video')) >= 500 then
    raise exception 'Đã đạt giới hạn 500 mục';
  end if;
  return new;
end $$;
revoke execute on function public.limit_social_videos() from public, anon, authenticated;

alter table public.social_posts drop constraint if exists social_posts_platform_check;
alter table public.social_posts
  add constraint social_posts_platform_check check (platform in ('facebook', 'youtube', 'tiktok', 'linkedin'));
