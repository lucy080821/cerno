-- Gói Miễn phí tách thử vài video dài thành Short (chạy SAU 0055). Mỗi dòng = một video đã dùng một lượt thử; số lượt ở PLAN_LIMITS.repurposeTrial.
-- `video_id` cố ý KHÔNG có khoá ngoại: xoá video khỏi thư viện không trả lại lượt. CHỈ service role đọc/ghi.
create table if not exists public.repurpose_trials (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  video_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, video_id)
);
alter table public.repurpose_trials enable row level security;
revoke all on public.repurpose_trials from anon, authenticated;
grant select, insert, delete on public.repurpose_trials to service_role;
