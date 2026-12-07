-- Đăng bài lên Facebook Reels, YouTube Shorts, TikTok cho subdomain social (chạy SAU 0035).
-- Gồm: thư viện video (social_videos), bài đăng theo từng nền tảng (social_posts), API key AI của người dùng (ai_user_keys),
-- kết nối OAuth đang chờ chọn tài khoản (oauth_pending, dùng cho bước chọn Fanpage), RPC claim_due_posts, bucket riêng tư social-videos.
-- Nâng giới hạn kết nối OAuth từ 10 lên 20 tài khoản/workspace.

-- ───────────────────────── Giới hạn kết nối OAuth: 20 ─────────────────────────
create or replace function public.limit_oauth_connections() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.oauth_connections where workspace_id = new.workspace_id) >= 20 then
    raise exception 'Đã đạt giới hạn 20 tài khoản kết nối';
  end if;
  return new;
end $$;
revoke execute on function public.limit_oauth_connections() from public, anon, authenticated;

-- ───────────────────────── Thư viện video ─────────────────────────
create table if not exists public.social_videos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  title text not null default '' check (length(title) <= 200),
  note text not null default '' check (length(note) <= 2000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  storage_path text check (storage_path is null or length(storage_path) <= 300),
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  mime text check (mime is null or length(mime) <= 100),
  duration_sec numeric check (duration_sec is null or duration_sec >= 0),
  width int check (width is null or width >= 0),
  height int check (height is null or height >= 0),
  thumbnail_path text check (thumbnail_path is null or length(thumbnail_path) <= 300),
  status text not null default 'uploading' check (status in ('uploading', 'ready', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists social_videos_ws on public.social_videos (workspace_id, created_at desc);

alter table public.social_videos enable row level security;
create policy sv_read on public.social_videos for select using (public.is_member(workspace_id));
create policy sv_insert on public.social_videos for insert with check (public.can_edit(workspace_id));
create policy sv_update on public.social_videos for update using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));
create policy sv_delete on public.social_videos for delete using (public.can_edit(workspace_id));

-- Người dùng chỉ ghi được nội dung (tên, ghi chú, thẻ). Thông tin file do server (service role) ghi sau khi kiểm file.
revoke insert, update on public.social_videos from anon, authenticated;
grant insert (workspace_id, created_by, title, note, tags) on public.social_videos to authenticated;
grant update (title, note, tags, updated_at) on public.social_videos to authenticated;

-- Tối đa 500 video mỗi workspace (khớp MAX_SOCIAL_VIDEOS ở lib/limits.ts).
create or replace function public.limit_social_videos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.social_videos where workspace_id = new.workspace_id) >= 500 then
    raise exception 'Đã đạt giới hạn 500 video';
  end if;
  return new;
end $$;
revoke execute on function public.limit_social_videos() from public, anon, authenticated;
drop trigger if exists social_videos_limit on public.social_videos;
create trigger social_videos_limit before insert on public.social_videos for each row execute function public.limit_social_videos();

-- ───────────────────────── Bài đăng (video × nền tảng) ─────────────────────────
create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  video_id uuid not null references public.social_videos (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  platform text not null check (platform in ('facebook', 'youtube', 'tiktok')),
  connection_id uuid references public.oauth_connections (id) on delete set null,
  title text not null default '' check (length(title) <= 100),
  caption text not null default '' check (length(caption) <= 5000),
  hashtags text[] not null default '{}' check (cardinality(hashtags) <= 30),
  options jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object' and pg_column_size(options) <= 8000),
  -- Lúc người dùng đồng ý gửi nội dung lên nền tảng (TikTok bắt buộc, kể cả khi hẹn giờ).
  consent_at timestamptz,
  scheduled_at timestamptz,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'publishing', 'processing', 'published', 'failed', 'canceled')),
  -- Mã tạm khi nền tảng xử lý bất đồng bộ (Facebook video_id, TikTok publish_id): có rồi thì không bao giờ upload lại.
  publish_ref text,
  remote_id text,
  remote_url text,
  published_at timestamptz,
  attempts int not null default 0,
  next_attempt_at timestamptz,
  lease_until timestamptz,
  last_error text,
  -- Ghi chú không phải lỗi (vd "video ở chế độ riêng tư vì app chưa được duyệt").
  notice text,
  stats jsonb,
  stats_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (video_id, platform)
);
create index if not exists social_posts_due on public.social_posts (status, scheduled_at);
create index if not exists social_posts_retry on public.social_posts (status, next_attempt_at);
create index if not exists social_posts_ws on public.social_posts (workspace_id, scheduled_at);

alter table public.social_posts enable row level security;
create policy sp_read on public.social_posts for select using (public.is_member(workspace_id));
create policy sp_insert on public.social_posts for insert with check (public.can_edit(workspace_id));
create policy sp_update on public.social_posts for update using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));
create policy sp_delete on public.social_posts for delete using (public.can_edit(workspace_id));

-- Người dùng chỉ ghi nội dung + giờ + trạng thái nháp/hẹn/huỷ. Kết quả đăng, số lần thử, số liệu: chỉ service role.
revoke insert, update on public.social_posts from anon, authenticated;
grant insert (workspace_id, video_id, created_by, platform, connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status)
  on public.social_posts to authenticated;
grant update (connection_id, title, caption, hashtags, options, consent_at, scheduled_at, status, updated_at)
  on public.social_posts to authenticated;

-- Chặn chuyển trạng thái sai từ phía người dùng (service role và SQL trực tiếp không bị chặn).
create or replace function public.social_posts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  if new.status not in ('draft', 'scheduled', 'canceled') then
    raise exception 'Trạng thái không hợp lệ';
  end if;
  if tg_op = 'UPDATE' and old.status not in ('draft', 'scheduled', 'failed', 'canceled') then
    raise exception 'Bài đang đăng hoặc đã đăng, không sửa được';
  end if;
  if new.status = 'scheduled' and new.scheduled_at is null then
    raise exception 'Thiếu giờ đăng';
  end if;
  if not exists (select 1 from public.social_videos v where v.id = new.video_id and v.workspace_id = new.workspace_id) then
    raise exception 'Video không thuộc workspace';
  end if;
  if new.connection_id is not null and not exists (
    select 1 from public.oauth_connections c where c.id = new.connection_id and c.workspace_id = new.workspace_id
  ) then
    raise exception 'Tài khoản không thuộc workspace';
  end if;
  return new;
end $$;
revoke execute on function public.social_posts_guard() from public, anon, authenticated;
drop trigger if exists social_posts_guard on public.social_posts;
create trigger social_posts_guard before insert or update on public.social_posts for each row execute function public.social_posts_guard();

-- Nhận các bài đến hạn để đăng (chỉ service role). Thuê 20 phút: tiến trình chết giữa chừng thì lượt sau nhận lại.
create or replace function public.claim_due_posts(p_limit integer default 10)
returns setof public.social_posts
language plpgsql security definer set search_path = public as $$
begin
  return query
  with due as (
    select id from public.social_posts
    where (status = 'scheduled' and scheduled_at <= now())
       or (status = 'failed' and next_attempt_at is not null and next_attempt_at <= now() and attempts < 3)
       or (status = 'publishing' and lease_until is not null and lease_until < now() and attempts < 3)
    order by coalesce(next_attempt_at, scheduled_at)
    limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update skip locked
  )
  update public.social_posts p
     set status = 'publishing',
         lease_until = now() + interval '20 minutes',
         attempts = p.attempts + 1,
         updated_at = now()
    from due
   where p.id = due.id
  returning p.*;
end $$;
revoke all on function public.claim_due_posts(integer) from public, anon, authenticated;
grant execute on function public.claim_due_posts(integer) to service_role;

-- ───────────────────────── API key AI của người dùng ─────────────────────────
create table if not exists public.ai_user_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('anthropic', 'openai', 'openai_compatible')),
  base_url text check (base_url is null or length(base_url) <= 300),
  model text not null check (length(model) between 1 and 100),
  key_enc text not null,
  key_hint text check (key_hint is null or length(key_hint) <= 8),
  label text check (label is null or length(label) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);
alter table public.ai_user_keys enable row level security;
create policy aik_read on public.ai_user_keys for select using (user_id = auth.uid());
revoke all on public.ai_user_keys from anon, authenticated;
grant select (id, workspace_id, user_id, provider, base_url, model, key_hint, label, created_at, updated_at) on public.ai_user_keys to authenticated;

-- ───────────────────────── Kết nối đang chờ chọn tài khoản ─────────────────────────
-- Facebook trả nhiều Fanpage: lưu tạm (mã hoá) 15 phút để người dùng tick chọn Page. Chỉ service role.
create table if not exists public.oauth_pending (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  payload_enc text not null,
  expires_at timestamptz not null default now() + interval '15 minutes',
  created_at timestamptz not null default now()
);
alter table public.oauth_pending enable row level security;
revoke all on public.oauth_pending from anon, authenticated;

-- ───────────────────────── Storage: bucket riêng tư ─────────────────────────
-- 50 MB/file (gói Free của Supabase). Lên gói Pro thì nâng ở đây VÀ ở MAX_VIDEO_BYTES (lib/limits.ts).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-videos', 'social-videos', false, 52428800, array['video/mp4', 'video/quicktime', 'video/webm', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Thư mục đầu = workspace id. So sánh dạng chữ để không lỗi ép kiểu với tên lạ.
create policy "social_videos_read" on storage.objects for select to authenticated
  using (bucket_id = 'social-videos' and exists (
    select 1 from public.workspace_members m where m.workspace_id::text = (storage.foldername(name))[1] and m.user_id = auth.uid()));
create policy "social_videos_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'social-videos' and exists (
    select 1 from public.workspace_members m where m.workspace_id::text = (storage.foldername(name))[1] and m.user_id = auth.uid() and m.role in ('owner', 'editor')));
create policy "social_videos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'social-videos' and exists (
    select 1 from public.workspace_members m where m.workspace_id::text = (storage.foldername(name))[1] and m.user_id = auth.uid() and m.role in ('owner', 'editor')));
