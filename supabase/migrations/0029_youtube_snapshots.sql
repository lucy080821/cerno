-- Ảnh chụp SỐ LIỆU CÔNG KHAI của kênh YouTube mỗi ngày (chạy SAU 0028).
-- API công khai chỉ cho số hiện tại, không có lịch sử; Cerno chụp mỗi ngày một dòng để tự dựng chuỗi theo thời gian
-- (người đăng ký tăng, lượt xem tăng mỗi ngày). Lịch sử chỉ bắt đầu từ ngày kết nối kênh.
-- Chỉ service role ghi (cron / API làm mới); thành viên workspace đọc được.
create table if not exists public.youtube_snapshots (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  channel_id text not null check (channel_id ~ '^UC[A-Za-z0-9_-]{22}$'),
  day date not null,
  -- Số người đăng ký công khai bị YouTube làm tròn 3 chữ số có nghĩa; null khi chủ kênh ẩn.
  subscribers bigint check (subscribers is null or subscribers >= 0),
  total_views bigint not null check (total_views >= 0),
  video_count integer not null check (video_count >= 0),
  primary key (workspace_id, channel_id, day)
);

alter table public.youtube_snapshots enable row level security;
create policy youtube_snapshots_read on public.youtube_snapshots for select using (public.is_member(workspace_id));
-- Không có policy ghi: chỉ service role (bỏ qua RLS) ghi được.
