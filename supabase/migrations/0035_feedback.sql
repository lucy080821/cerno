-- Góp ý của người dùng (nút "Góp ý" ở thanh trên cùng của app).
-- Chỉ service role đọc/ghi (RLS bật, không có policy): người dùng gửi qua API POST /api/feedback, chủ Cerno đọc trong SQL Editor:
--   select created_at, kind, rating, message, email, page from public.feedback order by created_at desc;
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  -- Email người gửi (chỉ lưu khi họ đồng ý cho liên hệ lại).
  email text check (email is null or length(email) <= 320),
  workspace_id uuid references public.workspaces (id) on delete set null,
  kind text not null check (kind in ('idea', 'bug', 'praise', 'other')),
  rating smallint check (rating is null or rating between 1 and 5),
  message text not null check (length(btrim(message)) between 1 and 4000),
  -- Trang đang mở khi gửi (đường dẫn, không có tham số).
  page text check (page is null or length(page) <= 300),
  status text not null default 'new' check (status in ('new', 'read', 'done'))
);

alter table public.feedback enable row level security;

create index if not exists feedback_recent on public.feedback (created_at desc);
