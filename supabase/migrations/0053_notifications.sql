-- Chuông thông báo trong app và tin admin gửi (chạy SAU 0052). Mọi bảng/hàm ở đây CHỈ service role dùng (RLS bật, không có policy).
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('news', 'info', 'incident', 'offer')),
  title text not null check (length(title) between 1 and 120),
  body text not null check (length(body) between 1 and 1000),
  title_en text check (length(title_en) <= 120),
  body_en text check (length(body_en) <= 1000),
  link text check (length(link) <= 500),
  audience text not null check (audience in ('all', 'free', 'paid', 'provider', 'users')),
  target_provider text,
  target_users uuid[] not null default '{}',
  publish_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at > publish_at)
);
create index if not exists announcements_publish_idx on public.announcements (publish_at desc);
alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;

-- Đã đọc / đã bấm nút. `key`: "a:<id tin admin>" hoặc khoá của sự kiện tự động (lib/notifications.ts).
create table if not exists public.notification_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (length(key) <= 160),
  read_at timestamptz not null default now(),
  clicked_at timestamptz,
  primary key (user_id, key)
);
create index if not exists notification_reads_key_idx on public.notification_reads (key);
alter table public.notification_reads enable row level security;
revoke all on public.notification_reads from anon, authenticated;

-- Tin này có dành cho người này không. Theo gói: xét gói THẬT đã mua (không tính đợt dùng thử); thuộc một workspace trả phí là "paid".
create or replace function public.announcement_targets(p_audience text, p_provider text, p_users uuid[], p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_audience
    when 'all' then true
    when 'users' then p_user = any (p_users)
    when 'provider' then exists (
      select 1 from public.workspace_members m join public.oauth_connections o on o.workspace_id = m.workspace_id
       where m.user_id = p_user and o.provider = p_provider)
    else (p_audience = 'paid') = exists (
      select 1 from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
       where m.user_id = p_user and w.plan = 'paid' and (w.plan_until is null or w.plan_until > now()))
  end
$$;

-- Tin đang hiện cho một người, mới nhất trước.
create or replace function public.announcements_for(p_user uuid)
returns table (id uuid, kind text, title text, body text, title_en text, body_en text, link text, publish_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.kind, a.title, a.body, a.title_en, a.body_en, a.link, a.publish_at
    from public.announcements a
   where a.revoked_at is null and a.publish_at <= now() and a.expires_at > now()
     and public.announcement_targets(a.audience, a.target_provider, a.target_users, p_user)
   order by a.publish_at desc limit 30
$$;

-- 50 tin mới nhất kèm thống kê cho trang quản trị. Người đã đọc rồi đổi gói vẫn tính là người nhận, nên số đọc không vượt số nhận.
-- shortcut: xét từng người dùng cho từng tin, cần tính theo tập hợp khi có hơn khoảng 10.000 người dùng.
create or replace function public.admin_announcements()
returns table (
  id uuid, kind text, title text, body text, title_en text, body_en text, link text, audience text, target_provider text,
  target_emails text[], publish_at timestamptz, expires_at timestamptz, revoked_at timestamptz,
  recipients bigint, reads bigint, clicks bigint
)
language sql stable security definer set search_path = public, auth as $$
  select a.id, a.kind, a.title, a.body, a.title_en, a.body_en, a.link, a.audience, a.target_provider,
    array(select u.email::text from auth.users u where u.id = any (a.target_users) order by 1),
    a.publish_at, a.expires_at, a.revoked_at,
    (select count(*) from auth.users u
      where public.announcement_targets(a.audience, a.target_provider, a.target_users, u.id)
         or exists (select 1 from public.notification_reads r where r.user_id = u.id and r.key = 'a:' || a.id)),
    (select count(*) from public.notification_reads r where r.key = 'a:' || a.id),
    (select count(*) from public.notification_reads r where r.key = 'a:' || a.id and r.clicked_at is not null)
  from (select * from public.announcements order by publish_at desc limit 50) a
  order by a.publish_at desc
$$;

-- Email → tài khoản, cho đối tượng "Người cụ thể".
create or replace function public.admin_users_by_email(p_emails text[])
returns table (id uuid, email text)
language sql stable security definer set search_path = public, auth as $$
  select u.id, lower(u.email) from auth.users u where lower(u.email) = any (p_emails)
$$;

revoke all on function public.announcement_targets(text, text, uuid[], uuid) from public, anon, authenticated;
revoke all on function public.announcements_for(uuid) from public, anon, authenticated;
revoke all on function public.admin_announcements() from public, anon, authenticated;
revoke all on function public.admin_users_by_email(text[]) from public, anon, authenticated;
grant execute on function public.announcement_targets(text, text, uuid[], uuid) to service_role;
grant execute on function public.announcements_for(uuid) to service_role;
grant execute on function public.admin_announcements() to service_role;
grant execute on function public.admin_users_by_email(text[]) to service_role;
