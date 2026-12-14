-- "Kênh" của app media = một nhóm tài khoản đăng bài của CÙNG một thương hiệu trên nhiều nền tảng
-- (ví dụ: một Fanpage + một kênh YouTube + một tài khoản TikTok). Hạn mức gói tính theo số KÊNH (Miễn phí 1, Trả phí 5),
-- mỗi kênh có tối đa một tài khoản cho mỗi nền tảng. CHẠY SAU 0041.

create table if not exists public.social_channels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
create index if not exists social_channels_ws on public.social_channels (workspace_id, created_at);

alter table public.social_channels enable row level security;
create policy sc_read on public.social_channels for select using (public.is_member(workspace_id));
-- Không có policy ghi: chỉ service role (API) tạo, đổi tên, xoá kênh, vì hạn mức theo gói được kiểm ở máy chủ.
revoke all on public.social_channels from anon, authenticated;
grant select on public.social_channels to authenticated;

alter table public.oauth_connections add column if not exists channel_id uuid references public.social_channels (id) on delete set null;
-- Mỗi kênh chỉ có MỘT tài khoản cho mỗi nền tảng.
create unique index if not exists oauth_connections_channel_provider on public.oauth_connections (channel_id, provider) where channel_id is not null;
grant select (channel_id) on public.oauth_connections to authenticated;

-- Dữ liệu cũ: xếp các tài khoản đã kết nối vào kênh theo thứ tự (tài khoản thứ k của mỗi nền tảng vào "Kênh k").
with ranked as (
  select id, workspace_id, row_number() over (partition by workspace_id, provider order by created_at, id) as rn
    from public.oauth_connections
   where provider in ('google_youtube_publish', 'facebook_pages', 'tiktok', 'instagram', 'linkedin') and channel_id is null
), needed as (
  select workspace_id, max(rn) as n from ranked group by workspace_id
), made as (
  insert into public.social_channels (workspace_id, name)
  select n.workspace_id, 'Kênh ' || g from needed n, generate_series(1, n.n) as g
  returning id, workspace_id, name
)
update public.oauth_connections c
   set channel_id = m.id
  from ranked r
  join made m on m.workspace_id = r.workspace_id and m.name = 'Kênh ' || r.rn
 where c.id = r.id;
