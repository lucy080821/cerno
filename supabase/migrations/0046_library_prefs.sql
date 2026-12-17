-- Tùy chỉnh bố cục Thư viện (kiểu lưới, khối trên cùng, 2 video tự chọn) của từng người dùng (chạy SAU 0045).
create table if not exists public.library_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.library_prefs enable row level security;
create policy lp_read on public.library_prefs for select using (user_id = auth.uid());
revoke all on public.library_prefs from anon, authenticated;
grant select on public.library_prefs to authenticated;
-- Ghi qua service role (API /api/publish/library-prefs).
