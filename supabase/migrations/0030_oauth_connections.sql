-- Kết nối tài khoản ngoài (OAuth) dùng chung cho nhiều nhà cung cấp (chạy SAU 0029).
-- Hiện có `google_youtube` (YouTube Analytics); sau này thêm `tiktok`, `meta`... không cần đổi bảng.
-- Mỗi dòng = MỘT tài khoản/kênh được một thành viên workspace cho phép Cerno đọc. Token được MÃ HOÁ AES-256-GCM ở server.
-- Client KHÔNG bao giờ đọc được cột token: chỉ cấp quyền SELECT trên các cột không bí mật; mọi thao tác ghi do service role làm.
create table if not exists public.oauth_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,30}$'),
  account_id text not null check (length(account_id) between 1 and 200),
  account_name text check (account_name is null or length(account_name) <= 200),
  scopes text[] not null default '{}',
  refresh_token_enc text not null,
  access_token_enc text,
  access_expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'revoked')),
  last_error text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, provider, account_id)
);

alter table public.oauth_connections enable row level security;

create policy oauth_connections_read on public.oauth_connections for select using (public.is_member(workspace_id));
-- Không có policy ghi: chỉ service role (bỏ qua RLS) ghi được.

revoke all on public.oauth_connections from anon, authenticated;
grant select (id, workspace_id, created_by, provider, account_id, account_name, scopes, status, last_error, last_synced_at, created_at, updated_at)
  on public.oauth_connections to authenticated;

-- Tối đa 10 tài khoản kết nối mỗi workspace.
create or replace function public.limit_oauth_connections() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.oauth_connections where workspace_id = new.workspace_id) >= 10 then
    raise exception 'Đã đạt giới hạn 10 tài khoản kết nối';
  end if;
  return new;
end $$;
revoke execute on function public.limit_oauth_connections() from public, anon, authenticated;

drop trigger if exists oauth_connections_limit on public.oauth_connections;
create trigger oauth_connections_limit before insert on public.oauth_connections
  for each row execute function public.limit_oauth_connections();
