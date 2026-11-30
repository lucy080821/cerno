-- Việc đã làm và thay đổi đang theo dõi (trang "Việc cần làm", hộp thoại "Thử thay đổi").
-- Mỗi dòng là một hành động của người bán: đánh dấu xong một việc gợi ý (source = 'todo') hoặc theo dõi một thay đổi đã thử
-- ở mô phỏng (source = 'whatif'). Cerno chụp số liệu TRƯỚC (baseline), rồi sau `measure_days` ngày đo lại bằng đúng công thức lãi
-- của các trang lãi và ghi `result` (so sánh trước/sau, không khẳng định nguyên nhân).
-- Đọc: mọi thành viên workspace. Thêm/xoá: owner/editor (can_edit). KHÔNG có policy sửa: kết quả đo chỉ do service role ghi.
create table if not exists public.todo_actions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source text not null check (source in ('todo', 'whatif')),
  -- Mã việc gợi ý (vd 'loss:SKU1'); chỉ có với source = 'todo'. Mỗi việc chỉ đánh dấu xong một lần.
  todo_key text check (todo_key is null or length(todo_key) <= 300),
  kind text not null check (length(kind) between 1 and 40),
  subject_key text check (subject_key is null or length(subject_key) <= 300),
  subject_name text not null default '' check (length(subject_name) <= 200),
  note text not null default '' check (length(note) <= 300),
  -- Thông số của thay đổi đã thử ({deltaPct, unitCost, adsDeltaPct}) và kết quả dự kiến của mô phỏng.
  plan jsonb not null default '{}'::jsonb,
  expected jsonb,
  baseline jsonb not null,
  -- Số ngày chờ trước khi đo (null = không đo, vd việc nhập giá vốn). done_on theo giờ Việt Nam.
  measure_days int check (measure_days is null or measure_days in (7, 14, 30)),
  done_on date not null,
  measure_after date,
  result jsonb,
  measured_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.todo_actions enable row level security;

create unique index if not exists todo_actions_todo_key on public.todo_actions (workspace_id, todo_key) where source = 'todo';
create index if not exists todo_actions_recent on public.todo_actions (workspace_id, created_at desc);
create index if not exists todo_actions_due on public.todo_actions (measure_after) where measure_days is not null and result is null;

create policy todo_actions_read on public.todo_actions for select using (public.is_member(workspace_id));
create policy todo_actions_insert on public.todo_actions for insert with check (public.can_edit(workspace_id));
create policy todo_actions_delete on public.todo_actions for delete using (public.can_edit(workspace_id));

-- Tối đa 500 dòng mỗi workspace (xoá bớt dòng cũ nếu chạm giới hạn).
create or replace function public.limit_todo_actions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.todo_actions where workspace_id = new.workspace_id) >= 500 then
    raise exception 'Đã đạt giới hạn 500 việc đã làm, hãy xoá bớt việc cũ';
  end if;
  return new;
end $$;
revoke execute on function public.limit_todo_actions() from public, anon, authenticated;

drop trigger if exists todo_actions_limit on public.todo_actions;
create trigger todo_actions_limit before insert on public.todo_actions
  for each row execute function public.limit_todo_actions();
