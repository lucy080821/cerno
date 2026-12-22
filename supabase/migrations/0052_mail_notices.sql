-- Thêm các loại email báo ở trang Cài đặt (chạy SAU 0051): nhật ký "đã báo việc gì" để không gửi trùng, và tổng dung lượng theo workspace.
create table if not exists public.media_mail_log (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (length(kind) <= 20),
  key text not null check (length(key) <= 120),
  created_at timestamptz not null default now(),
  primary key (workspace_id, kind, key)
);
create index if not exists media_mail_log_created_idx on public.media_mail_log (created_at);
alter table public.media_mail_log enable row level security;
-- Không có policy: chỉ service role đọc/ghi.
revoke all on public.media_mail_log from anon, authenticated;

-- Workspace đang dùng từ p_min byte trở lên (cùng cách tính với lib/server/publish/quota.ts#storageUsed), nhiều nhất trước.
create or replace function public.media_storage_above(p_min bigint)
returns table (workspace_id uuid, owner_id uuid, used bigint)
language sql stable security definer set search_path = public as $$
  select w.id, w.owner_id, sum(coalesce(v.size_bytes, 0) + coalesce(v.subtitled_size, 0))::bigint
    from public.social_videos v join public.workspaces w on w.id = v.workspace_id
   group by w.id, w.owner_id
  having sum(coalesce(v.size_bytes, 0) + coalesce(v.subtitled_size, 0)) >= p_min
   order by 3 desc
$$;
revoke all on function public.media_storage_above(bigint) from public, anon, authenticated;
grant execute on function public.media_storage_above(bigint) to service_role;
