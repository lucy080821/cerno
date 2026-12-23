-- Vai trò admin "analyst" + trình SQL ở admin.cerno.cloud/admin/sql. Chạy SAU 0053.
-- Cô lập: câu SQL chạy bằng role Postgres `analyst_ro`, role này CHỈ đọc được các view trong schema `analytics`
-- (đã che dữ liệu cá nhân). Muốn mở thêm dữ liệu thì thêm cột/view ở đây, không cấp quyền thẳng trên bảng `public`.

alter table public.admin_users drop constraint if exists admin_users_role_check;
alter table public.admin_users add constraint admin_users_role_check
  check (role in ('owner', 'admin', 'support', 'billing', 'auditor', 'analyst', 'viewer'));

-- Nhật ký mọi câu đã chạy (ghi TRƯỚC khi chạy) và truy vấn đã lưu, dùng chung. Chỉ service role đọc/ghi.
create table if not exists public.admin_sql_runs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  actor_email text,
  sql text not null,
  status text not null default 'running' check (status in ('running', 'ok', 'error')),
  row_count int,
  ms int,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists admin_sql_runs_created_idx on public.admin_sql_runs (created_at desc);
alter table public.admin_sql_runs enable row level security;
revoke all on public.admin_sql_runs from anon, authenticated;

create table if not exists public.admin_sql_queries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  sql text not null check (char_length(sql) between 1 and 20000),
  created_by uuid references auth.users (id) on delete set null,
  created_by_email text,
  updated_at timestamptz not null default now()
);
alter table public.admin_sql_queries enable row level security;
revoke all on public.admin_sql_queries from anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'analyst_ro') then
    create role analyst_ro nologin noinherit;
  end if;
end $$;
grant analyst_ro to current_user; -- để chuyển chủ hàm bên dưới (postgres của Supabase không phải superuser)

create schema if not exists analytics;
revoke all on schema analytics from public;

-- View chạy bằng quyền chủ view nên analyst_ro không cần (và không có) quyền trên bảng gốc.
-- KHÔNG đưa ra: email thật, tên workspace (mặc định là tên người), tên kênh/tài khoản, tiêu đề, caption, lời thoại, chat, góp ý, token, link.
create or replace view analytics.users as
  select u.id,
    left(split_part(u.email, '@', 1), 2) || '***@' || split_part(u.email, '@', 2) as email_masked,
    u.raw_app_meta_data ->> 'provider' as sign_in_provider,
    u.raw_user_meta_data ->> 'signup_source' as signup_source,
    u.email_confirmed_at is not null as email_confirmed,
    u.created_at, u.last_sign_in_at
  from auth.users u;

create or replace view analytics.workspaces as
  select id, owner_id, plan, plan_until, auto_renew, created_at from public.workspaces;

create or replace view analytics.workspace_members as
  select workspace_id, user_id, role from public.workspace_members;

create or replace view analytics.channels as
  select id, workspace_id, created_at from public.social_channels;

create or replace view analytics.connections as
  select id, workspace_id, channel_id, created_by, provider, status, last_error is not null as has_error, created_at, updated_at
  from public.oauth_connections;

create or replace view analytics.media as
  select id, workspace_id, created_by, coalesce(kind, 'video') as kind, status, mime, size_bytes, subtitled_size,
    duration_sec, width, height, coalesce(cardinality(tags), 0) as tag_count,
    analysis_status, analysis_started_at, analyzed_at,
    transcript is not null as has_transcript, subtitles is not null as has_subtitles, created_at, updated_at
  from public.social_videos;

create or replace view analytics.posts as
  select id, workspace_id, video_id as media_id, connection_id, created_by, platform, status,
    scheduled_at, published_at, attempts,
    left(regexp_replace(last_error, '[^[:space:]@]+@[^[:space:]@]+', '***', 'g'), 300) as last_error,
    coalesce(char_length(caption), 0) as caption_length, coalesce(cardinality(hashtags), 0) as hashtag_count,
    coalesce(options ->> 'story' = 'true', false) as is_story,
    case when jsonb_typeof(options -> 'carousel') = 'array' then jsonb_array_length(options -> 'carousel') else 0 end as carousel_extra,
    case when jsonb_typeof(stats -> 'views') = 'number' then (stats ->> 'views')::numeric end as views,
    case when jsonb_typeof(stats -> 'likes') = 'number' then (stats ->> 'likes')::numeric end as likes,
    case when jsonb_typeof(stats -> 'comments') = 'number' then (stats ->> 'comments')::numeric end as comments,
    case when jsonb_typeof(stats -> 'shares') = 'number' then (stats ->> 'shares')::numeric end as shares,
    stats_at, created_at, updated_at
  from public.social_posts;

create or replace view analytics.payments as
  select id, workspace_id, created_by, amount_vnd, months, provider, status, created_at, paid_at from public.payments;

create or replace view analytics.ai_usage as
  select user_id, day, provider, requests, input_tokens, output_tokens, cost_micro from public.ai_usage;

create or replace view analytics.ai_own_usage as
  select user_id, day, model, requests, input_tokens, output_tokens, cost_micro from public.ai_own_usage;

create or replace view analytics.ai_chats as
  select c.id, c.workspace_id, c.user_id, c.created_at, c.updated_at,
    (select count(*) from public.ai_messages m where m.chat_id = c.id) as message_count
  from public.ai_chats c;

create or replace view analytics.feature_usage as
  select user_id, feature, period, n from public.feature_usage;

create or replace view analytics.feedback as
  select id, user_id, workspace_id, kind, rating, page, status, created_at from public.feedback;

create or replace view analytics.announcements as
  select id, kind, audience, target_provider, publish_at, expires_at, revoked_at, created_at from public.announcements;

create or replace view analytics.notification_reads as
  select user_id, key, read_at, clicked_at from public.notification_reads;

create or replace view analytics.mail_log as
  select workspace_id, kind, created_at from public.media_mail_log;

revoke all on all tables in schema analytics from public, anon, authenticated;
grant usage on schema analytics to analyst_ro;
grant select on all tables in schema analytics to analyst_ro;

-- Chạy MỘT câu đọc và trả {columns, rows, truncated}; dòng là mảng để giữ thứ tự cột và cột trùng tên.
-- Các lớp chặn: hàm thuộc sở hữu analyst_ro + security definer (Postgres cấm SET ROLE bên trong), giao dịch chỉ đọc,
-- con trỏ chỉ nhận một câu trả về dòng, và khối con luôn bị hoàn tác để `set_config` của câu SQL không dính lại kết nối dùng chung.
-- statement_timeout: PostgREST 12+ áp trước khi gọi hàm; bản cũ hơn thì vẫn còn hạn 8 giây của role authenticator.
create or replace function public.admin_run_sql(p_sql text, p_limit int default 5000)
returns json
language plpgsql security definer
set search_path = analytics, pg_temp
set timezone = 'Asia/Ho_Chi_Minh'
set statement_timeout = '15s'
as $$
declare
  c refcursor;
  r record;
  line text;
  cols json;
  lines text[] := '{}';
  n int := 0;
  bytes bigint := 0;
  cut boolean := false;
  got boolean;
begin
  begin
    perform pg_catalog.set_config('transaction_read_only', 'on', true);
    open c for execute p_sql;
    loop
      fetch c into r;
      got := found; -- `select into` bên dưới ghi đè FOUND
      if cols is null then
        select pg_catalog.json_agg(k) into cols from pg_catalog.json_object_keys(pg_catalog.row_to_json(r)) k;
      end if;
      exit when not got;
      if n >= p_limit then cut := true; exit; end if;
      -- Số nguyên quá 15 chữ số trả dạng chữ vì JavaScript làm tròn.
      select coalesce(pg_catalog.json_agg(case when e.value::text ~ '^-?[0-9]{16,}$' then pg_catalog.to_json(e.value::text) else e.value end order by e.ord), '[]')::text
        into line from pg_catalog.json_each(pg_catalog.row_to_json(r)) with ordinality e(key, value, ord);
      bytes := bytes + pg_catalog.octet_length(line);
      if bytes > 4000000 then cut := true; exit; end if;
      lines := lines || line;
      n := n + 1;
    end loop;
    raise exception using errcode = 'ZA001';
  exception when sqlstate 'ZA001' then null;
  end;
  return pg_catalog.json_build_object('columns', coalesce(cols, '[]'), 'rows', ('[' || pg_catalog.array_to_string(lines, ',') || ']')::json, 'truncated', cut);
end $$;

revoke execute on function public.admin_run_sql(text, int) from public, anon, authenticated;
grant execute on function public.admin_run_sql(text, int) to service_role;
-- Chủ mới phải có quyền CREATE trên schema lúc chuyển; thu lại ngay sau đó.
grant create on schema public to analyst_ro;
alter function public.admin_run_sql(text, int) owner to analyst_ro;
revoke create on schema public from analyst_ro;
