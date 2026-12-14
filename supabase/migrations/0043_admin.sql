-- Trang quản trị admin.cerno.cloud: danh sách admin có phân quyền, nhật ký thao tác, và các hàm số liệu toàn doanh nghiệp.
-- Mọi thứ CHỈ service role đọc/ghi (RLS bật, không có policy; hàm thu hồi quyền của anon/authenticated).
-- Thêm admin đầu tiên bằng SQL (xem docs/admin-panel.md):
--   insert into public.admin_users (user_id, email, role) select id, email, 'owner' from auth.users where email = '<email>';

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null check (role in ('owner', 'admin', 'support', 'viewer')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
alter table public.admin_users enable row level security;

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  actor_email text,
  action text not null,
  target text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
alter table public.admin_audit_log enable row level security;

-- Tìm người dùng theo email (để thêm admin).
create or replace function public.admin_find_user(p_email text)
returns table (id uuid, email text)
language sql security definer set search_path = public, auth
as $$ select u.id, u.email::text from auth.users u where lower(u.email) = lower(p_email) limit 1 $$;

-- Danh sách workspace kèm mức dùng (tìm theo tên hoặc email chủ).
create or replace function public.admin_workspaces(p_q text default '', p_limit int default 100)
returns table (
  id uuid, name text, owner_email text, plan text, plan_until timestamptz, created_at timestamptz,
  videos bigint, storage_bytes bigint, channels bigint, posts bigint, published bigint, last_post_at timestamptz
)
language sql security definer set search_path = public, auth
as $$
  select w.id, w.name, u.email::text, w.plan, w.plan_until, w.created_at,
    (select count(*) from public.social_videos v where v.workspace_id = w.id),
    (select coalesce(sum(coalesce(v.size_bytes, 0) + coalesce(v.subtitled_size, 0)), 0)::bigint from public.social_videos v where v.workspace_id = w.id),
    (select count(*) from public.social_channels c where c.workspace_id = w.id),
    (select count(*) from public.social_posts p where p.workspace_id = w.id),
    (select count(*) from public.social_posts p where p.workspace_id = w.id and p.status = 'published'),
    (select max(p.created_at) from public.social_posts p where p.workspace_id = w.id)
  from public.workspaces w
  left join auth.users u on u.id = w.owner_id
  where coalesce(p_q, '') = '' or w.name ilike '%' || p_q || '%' or u.email ilike '%' || p_q || '%'
  order by w.created_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 500))
$$;

-- Toàn bộ số liệu trong MỘT lần gọi (jsonb). p_days = độ dài các biểu đồ theo ngày (giờ VN).
create or replace function public.admin_overview(p_days int default 30)
returns jsonb
language sql security definer set search_path = public, auth, storage
as $$
  with
  d as (select greatest(7, least(coalesce(p_days, 30), 180)) as n),
  days as (
    select (generate_series(((now() at time zone 'Asia/Ho_Chi_Minh')::date - ((select n from d) - 1)), (now() at time zone 'Asia/Ho_Chi_Minh')::date, interval '1 day'))::date as day
  ),
  paid_ws as (
    select id from public.workspaces where plan = 'paid' and (plan_until is null or plan_until > now())
  )
  select jsonb_build_object(
    'generated_at', now(),
    'days', (select n from d),
    'workspaces', jsonb_build_object(
      'total', (select count(*) from public.workspaces),
      'paid', (select count(*) from paid_ws),
      'free', (select count(*) from public.workspaces) - (select count(*) from paid_ws),
      'expiring_7d', (select count(*) from public.workspaces where plan = 'paid' and plan_until between now() and now() + interval '7 days'),
      'expired', (select count(*) from public.workspaces where plan = 'paid' and plan_until is not null and plan_until <= now()),
      'paid_never_expire', (select count(*) from public.workspaces where plan = 'paid' and plan_until is null)
    ),
    'revenue', jsonb_build_object(
      'total', (select coalesce(sum(amount_vnd), 0) from public.payments where status = 'paid'),
      'last_30d', (select coalesce(sum(amount_vnd), 0) from public.payments where status = 'paid' and paid_at > now() - interval '30 days'),
      'prev_30d', (select coalesce(sum(amount_vnd), 0) from public.payments where status = 'paid' and paid_at <= now() - interval '30 days' and paid_at > now() - interval '60 days'),
      'paid_orders', (select count(*) from public.payments where status = 'paid'),
      'pending_orders', (select count(*) from public.payments where status = 'pending' and created_at > now() - interval '2 days'),
      'paying_workspaces', (select count(distinct workspace_id) from public.payments where status = 'paid'),
      'repeat_workspaces', (select count(*) from (select workspace_id from public.payments where status = 'paid' group by workspace_id having count(*) > 1) r),
      'by_month', coalesce((
        select jsonb_agg(jsonb_build_object('month', m, 'amount', a, 'orders', c) order by m)
        from (
          select to_char(date_trunc('month', paid_at at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM') m, sum(amount_vnd) a, count(*) c
          from public.payments where status = 'paid' and paid_at > now() - interval '12 months' group by 1
        ) x), '[]'::jsonb),
      'recent', coalesce((
        select jsonb_agg(jsonb_build_object('order_code', order_code, 'workspace', workspace_name, 'amount', amount_vnd, 'months', months, 'status', status, 'at', ts) order by ts desc)
        from (
          select p.order_code, w.name workspace_name, p.amount_vnd, p.months, p.status, coalesce(p.paid_at, p.created_at) as ts
          from public.payments p left join public.workspaces w on w.id = p.workspace_id
          order by coalesce(p.paid_at, p.created_at) desc limit 10
        ) x), '[]'::jsonb)
    ),
    'users', jsonb_build_object(
      'total', (select count(*) from auth.users),
      'new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
      'new_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
      'active_1d', (select count(*) from auth.users where last_sign_in_at > now() - interval '1 day'),
      'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
      'active_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
      'signups', coalesce((
        select jsonb_agg(jsonb_build_object('day', days.day, 'n', coalesce(s.n, 0)) order by days.day)
        from days left join (
          select (created_at at time zone 'Asia/Ho_Chi_Minh')::date as day, count(*) n from auth.users group by 1
        ) s on s.day = days.day), '[]'::jsonb)
    ),
    'funnel', jsonb_build_object(
      'signed_up', (select count(*) from public.workspaces),
      'connected', (select count(distinct workspace_id) from public.oauth_connections where provider in ('google_youtube_publish', 'facebook_pages', 'tiktok', 'instagram', 'linkedin')),
      'uploaded', (select count(distinct workspace_id) from public.social_videos),
      'composed', (select count(distinct workspace_id) from public.social_posts),
      'published', (select count(distinct workspace_id) from public.social_posts where status = 'published'),
      'paid_ever', (select count(distinct workspace_id) from public.payments where status = 'paid')
    ),
    'usage', jsonb_build_object(
      'videos', (select count(*) from public.social_videos where coalesce(kind, 'video') = 'video'),
      'images', (select count(*) from public.social_videos where kind = 'image'),
      'posts', (select count(*) from public.social_posts),
      'posts_by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.social_posts group by 1) x), '{}'::jsonb),
      'posts_by_platform', coalesce((
        select jsonb_agg(jsonb_build_object('platform', platform, 'total', t, 'published', p, 'failed', f) order by t desc)
        from (select platform, count(*) t, count(*) filter (where status = 'published') p, count(*) filter (where status = 'failed') f from public.social_posts group by 1) x), '[]'::jsonb),
      'uploads', coalesce((
        select jsonb_agg(jsonb_build_object('day', days.day, 'n', coalesce(s.n, 0)) order by days.day)
        from days left join (
          select (created_at at time zone 'Asia/Ho_Chi_Minh')::date as day, count(*) n from public.social_videos group by 1
        ) s on s.day = days.day), '[]'::jsonb),
      'published_series', coalesce((
        select jsonb_agg(jsonb_build_object('day', days.day, 'n', coalesce(s.n, 0)) order by days.day)
        from days left join (
          select (published_at at time zone 'Asia/Ho_Chi_Minh')::date as day, count(*) n from public.social_posts where status = 'published' group by 1
        ) s on s.day = days.day), '[]'::jsonb),
      'scheduled_upcoming', (select count(*) from public.social_posts where status = 'scheduled' and scheduled_at > now()),
      'failed_7d', (select count(*) from public.social_posts where status = 'failed' and updated_at > now() - interval '7 days'),
      'stuck', (select count(*) from public.social_posts where status in ('publishing', 'processing') and updated_at < now() - interval '3 hours'),
      'overdue', (select count(*) from public.social_posts where status = 'scheduled' and scheduled_at < now() - interval '15 minutes'),
      'recent_failures', coalesce((
        select jsonb_agg(jsonb_build_object('platform', platform, 'error', left(coalesce(last_error, ''), 160), 'at', updated_at) order by updated_at desc)
        from (select platform, last_error, updated_at from public.social_posts where status = 'failed' order by updated_at desc limit 8) x), '[]'::jsonb),
      'ai_analyzed', (select count(*) from public.social_videos where analysis_status = 'done')
    ),
    'ai', jsonb_build_object(
      'requests_month', (select coalesce(sum(requests), 0) from public.ai_usage where day >= date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date),
      'cost_micro_month', (select coalesce(sum(cost_micro), 0) from public.ai_usage where day >= date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date),
      'users_month', (select count(distinct user_id) from public.ai_usage where day >= date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date),
      'cost_micro_total', (select coalesce(sum(cost_micro), 0) from public.ai_usage),
      'by_provider', coalesce((
        select jsonb_agg(jsonb_build_object('provider', provider, 'requests', r, 'cost_micro', c) order by c desc)
        from (select provider, sum(requests) r, sum(cost_micro) c from public.ai_usage where day >= date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date group by 1) x), '[]'::jsonb)
    ),
    'infra', jsonb_build_object(
      'media_bytes', (select coalesce(sum(coalesce(size_bytes, 0) + coalesce(subtitled_size, 0)), 0) from public.social_videos),
      'bucket_bytes', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'social-videos'),
      'bucket_objects', (select count(*) from storage.objects where bucket_id = 'social-videos'),
      'db_bytes', (select pg_database_size(current_database())),
      'connections', coalesce((
        select jsonb_agg(jsonb_build_object('provider', provider, 'active', a, 'revoked', r, 'error', e) order by provider)
        from (select provider, count(*) filter (where status = 'active') a, count(*) filter (where status <> 'active') r, count(*) filter (where last_error is not null) e from public.oauth_connections group by 1) x), '[]'::jsonb),
      'notify_failed_7d', (select count(*) from public.notification_log where status <> 'sent' and created_at > now() - interval '7 days')
    ),
    'top_workspaces', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'plan', plan, 'bytes', bytes, 'videos', videos) order by bytes desc)
      from (
        select w.id, w.name, w.plan, coalesce(sum(coalesce(v.size_bytes, 0) + coalesce(v.subtitled_size, 0)), 0)::bigint bytes, count(v.id) videos
        from public.workspaces w left join public.social_videos v on v.workspace_id = w.id group by w.id order by 4 desc limit 5
      ) x), '[]'::jsonb)
  )
$$;

revoke execute on function public.admin_find_user(text), public.admin_workspaces(text, int), public.admin_overview(int) from public, anon, authenticated;
grant execute on function public.admin_find_user(text), public.admin_workspaces(text, int), public.admin_overview(int) to service_role;
