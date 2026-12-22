-- Trang Cài đặt của app media (chạy SAU 0050): giờ đăng ưa thích, bật/tắt email báo, hồ sơ thương hiệu cho AI (chung + riêng từng kênh).
create table if not exists public.media_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.media_settings enable row level security;
drop policy if exists ms_read on public.media_settings;
create policy ms_read on public.media_settings for select using (public.is_member(workspace_id));
revoke all on public.media_settings from anon, authenticated;
grant select on public.media_settings to authenticated;
-- Ghi qua service role (API /api/publish/settings).

-- Đã gửi email báo cho lần lỗi / lần hết hạn nào. Chỉ service role đọc/ghi (không cấp quyền cột cho người dùng).
alter table public.social_posts add column if not exists fail_notified_at timestamptz;
alter table public.oauth_connections add column if not exists expiry_notified_for timestamptz;

-- Nhận các bài lỗi HẲN (hết lượt thử lại) trong 24 giờ chưa báo. UPDATE nguyên tử nên hai cron chạy chồng không gửi trùng.
-- Bài sửa rồi lỗi lại thì `updated_at` mới hơn lần báo trước nên được báo lại (1 phút bù lệch đồng hồ máy chủ và DB).
create or replace function public.claim_failed_post_notices()
returns table (post_id uuid, workspace_id uuid, owner_id uuid, platform text, title text, account_name text, scheduled_at timestamptz, reason text)
language sql security definer set search_path = public as $$
  with claimed as (
    update public.social_posts p set fail_notified_at = now()
     where p.status = 'failed' and p.next_attempt_at is null
       and p.updated_at > now() - interval '24 hours'
       and (p.fail_notified_at is null or p.updated_at > p.fail_notified_at + interval '1 minute')
    returning p.*
  )
  select c.id, c.workspace_id, w.owner_id, c.platform, coalesce(nullif(c.title, ''), v.title, ''), o.account_name, c.scheduled_at, c.last_error
    from claimed c
    join public.workspaces w on w.id = c.workspace_id
    left join public.social_videos v on v.id = c.video_id
    left join public.oauth_connections o on o.id = c.connection_id
   order by c.scheduled_at nulls last
$$;

-- Nhận các kết nối không tự làm mới được (p_providers, hiện là LinkedIn) sẽ hết hạn trong p_days ngày; mỗi mốc hết hạn chỉ nhận một lần.
create or replace function public.claim_expiring_connection_notices(p_providers text[], p_days int)
returns table (connection_id uuid, workspace_id uuid, owner_id uuid, provider text, account_name text, expires_at timestamptz)
language sql security definer set search_path = public as $$
  with claimed as (
    update public.oauth_connections o set expiry_notified_for = o.access_expires_at
     where o.provider = any (p_providers) and o.status = 'active'
       and o.access_expires_at > now() and o.access_expires_at < now() + make_interval(days => p_days)
       and o.expiry_notified_for is distinct from o.access_expires_at
    returning o.*
  )
  select c.id, c.workspace_id, w.owner_id, c.provider, c.account_name, c.access_expires_at
    from claimed c join public.workspaces w on w.id = c.workspace_id
$$;

revoke all on function public.claim_failed_post_notices() from public, anon, authenticated;
revoke all on function public.claim_expiring_connection_notices(text[], int) from public, anon, authenticated;
grant execute on function public.claim_failed_post_notices() to service_role;
grant execute on function public.claim_expiring_connection_notices(text[], int) to service_role;
