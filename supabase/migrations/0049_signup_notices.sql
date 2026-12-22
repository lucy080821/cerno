-- Email báo admin khi có người dùng mới (chạy SAU 0048). Bảng ghi ai đã được báo để không gửi trùng; CHỈ service role đọc/ghi.
create table if not exists public.signup_notices (
  user_id uuid primary key references auth.users (id) on delete cascade,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.signup_notices enable row level security;
revoke all on public.signup_notices from anon, authenticated;

-- Nhận tối đa p_limit người mới chưa báo (tạo trong 24 giờ và ĐÃ đăng nhập, nên email gõ bừa chưa nhập mã không tính).
-- Nhận rồi mà gửi hỏng thì 10 phút sau được nhận lại. Chờ 30 giây sau khi đăng nhập để callback kịp ghi nguồn truy cập.
create or replace function public.claim_signup_notices(p_limit int default 10)
returns table (
  user_id uuid, email text, name text, provider text, source text, created_at timestamptz,
  workspace_name text, plan text, plan_until timestamptz,
  nth bigint, today bigint, this_month bigint
)
language sql security definer set search_path = public, auth
as $$
  with claimed as (
    insert into public.signup_notices as n (user_id)
    select u.id from auth.users u
    left join public.signup_notices s on s.user_id = u.id
    where u.created_at > now() - interval '24 hours'
      and u.last_sign_in_at < now() - interval '30 seconds'
      and u.email is not null
      and (s.user_id is null or (s.sent_at is null and s.claimed_at < now() - interval '10 minutes'))
    order by u.created_at
    limit greatest(1, least(coalesce(p_limit, 10), 50))
    on conflict on constraint signup_notices_pkey do update set claimed_at = now()
      where n.sent_at is null and n.claimed_at < now() - interval '10 minutes'
    returning n.user_id
  ),
  signed as (select x.created_at, x.created_at at time zone 'Asia/Ho_Chi_Minh' as vn from auth.users x where x.last_sign_in_at is not null),
  vn_now as (select now() at time zone 'Asia/Ho_Chi_Minh' as t)
  select u.id, u.email::text,
    coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
    u.raw_app_meta_data ->> 'provider',
    u.raw_user_meta_data ->> 'signup_source',
    u.created_at, w.name, w.plan, w.plan_until,
    (select count(*) from signed where signed.created_at <= u.created_at),
    (select count(*) from signed, vn_now where signed.vn >= date_trunc('day', vn_now.t)),
    (select count(*) from signed, vn_now where signed.vn >= date_trunc('month', vn_now.t))
  from claimed c
  join auth.users u on u.id = c.user_id
  left join lateral (select ws.name, ws.plan, ws.plan_until from public.workspaces ws where ws.owner_id = u.id order by ws.created_at limit 1) w on true
  order by u.created_at
$$;
revoke execute on function public.claim_signup_notices(int) from public, anon, authenticated;
grant execute on function public.claim_signup_notices(int) to service_role;
