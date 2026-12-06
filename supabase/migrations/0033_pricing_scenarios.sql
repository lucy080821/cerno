-- Kịch bản định giá đã lưu (hộp thoại "Thử thay đổi" ở trang Sản phẩm và giá vốn).
-- Lưu THÔNG SỐ kịch bản (sản phẩm, % đổi giá, giá vốn mới, % quảng cáo), KHÔNG lưu kết quả: mỗi lần mở, Cerno tính lại
-- trên dữ liệu hiện tại nên số luôn đúng với đơn mới nhất.
-- Đọc: mọi thành viên workspace. Thêm/sửa/xoá: owner/editor (can_edit). Giới hạn số kịch bản theo gói được kiểm ở API.
create table if not exists public.pricing_scenarios (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  -- { key, productName, deltaPct?, unitCost?, adsDeltaPct? } — đúng hình của hộp thoại (một sản phẩm mỗi kịch bản).
  spec jsonb not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.pricing_scenarios enable row level security;

create index if not exists pricing_scenarios_recent on public.pricing_scenarios (workspace_id, created_at desc);

create policy pricing_scenarios_read on public.pricing_scenarios for select using (public.is_member(workspace_id));
create policy pricing_scenarios_insert on public.pricing_scenarios for insert with check (public.can_edit(workspace_id));
create policy pricing_scenarios_update on public.pricing_scenarios for update
  using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));
create policy pricing_scenarios_delete on public.pricing_scenarios for delete using (public.can_edit(workspace_id));

-- Trần cứng 200 kịch bản mỗi workspace (giới hạn theo gói nằm ở API, đây là chốt chặn cuối).
create or replace function public.limit_pricing_scenarios() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.pricing_scenarios where workspace_id = new.workspace_id) >= 200 then
    raise exception 'Đã đạt giới hạn 200 kịch bản định giá, hãy xoá bớt kịch bản cũ';
  end if;
  return new;
end $$;
revoke execute on function public.limit_pricing_scenarios() from public, anon, authenticated;

drop trigger if exists pricing_scenarios_limit on public.pricing_scenarios;
create trigger pricing_scenarios_limit before insert on public.pricing_scenarios
  for each row execute function public.limit_pricing_scenarios();
