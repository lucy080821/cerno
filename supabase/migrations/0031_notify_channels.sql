-- 0031: Kênh nhận thông báo ngoài email (Telegram) cho báo cáo định kỳ và cảnh báo.
-- Chạy SAU 0030. Mỗi người dùng nối tối đa MỘT tài khoản Telegram; người nhận được tìm theo EMAIL (khớp email đăng nhập lúc nối).

create table public.notify_channels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null check (email = lower(email)),
  kind text not null check (kind in ('telegram')),
  chat_id text not null check (length(chat_id) between 1 and 40),
  label text not null default '' check (length(label) <= 120),
  created_at timestamptz not null default now(),
  unique (user_id, kind),
  unique (kind, chat_id)
);
create index notify_channels_email_idx on public.notify_channels (email, kind);

alter table public.notify_channels enable row level security;
-- Người dùng chỉ XEM và NGẮT kết nối của chính mình; việc nối do server (service role) ghi sau khi xác thực mã trong bot.
create policy nc_select on public.notify_channels for select to authenticated using (user_id = auth.uid());
create policy nc_delete on public.notify_channels for delete to authenticated using (user_id = auth.uid());
revoke all on public.notify_channels from anon;
revoke insert, update on public.notify_channels from authenticated;

-- Kênh gửi của từng đăng ký báo cáo (luật cảnh báo đã có cột channels từ 0012).
alter table public.report_subscriptions
  add column channels text[] not null default '{email}' check (channels <@ array['email', 'telegram']::text[] and cardinality(channels) >= 1);
grant insert (channels) on public.report_subscriptions to authenticated;
grant update (channels) on public.report_subscriptions to authenticated;
