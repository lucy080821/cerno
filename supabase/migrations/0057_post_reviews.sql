-- Link cho khách duyệt bài (chạy SAU 0056). `id` (uuid ngẫu nhiên) chính là mã trong link /review/<id>. CHỈ service role đọc/ghi.
create table if not exists public.post_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  video_id uuid not null references public.social_videos (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  -- Các bài khách được xem, và dấu vân tay nội dung lúc gửi: nội dung đổi thì link hết hiệu lực.
  post_ids uuid[] not null,
  content_hash text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'changes')),
  comment text check (char_length(comment) <= 1000),
  -- Khách đã duyệt nhưng không lên lịch được: lý do cho người dùng.
  schedule_error text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  decided_at timestamptz
);
create index if not exists post_reviews_video on public.post_reviews (workspace_id, video_id, created_at desc);
create index if not exists post_reviews_decided on public.post_reviews (workspace_id, decided_at desc) where decided_at is not null;
alter table public.post_reviews enable row level security;
revoke all on public.post_reviews from anon, authenticated;
grant select, insert, update, delete on public.post_reviews to service_role;
