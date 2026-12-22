-- Lượt gọi Claude bằng key RIÊNG của người dùng (chạy SAU 0049). Tách khỏi `ai_usage` để không ăn vào hạn mức lượt và
-- ngân sách tháng của Cerno (các hàm 0010/0043 cộng mọi dòng của bảng đó). Chỉ số đếm, không có nội dung; CHỈ service role đọc/ghi.
create table if not exists public.ai_own_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,                       -- ngày theo giờ Việt Nam
  model text not null,
  requests int not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_micro bigint not null default 0,    -- ước tính, micro-USD
  primary key (user_id, day, model)
);
create index if not exists ai_own_usage_day_idx on public.ai_own_usage (day);
alter table public.ai_own_usage enable row level security;
revoke all on public.ai_own_usage from anon, authenticated;
grant select, insert, update, delete on public.ai_own_usage to service_role;

create or replace function public.ai_own_usage_record(p_user uuid, p_model text, p_input bigint, p_output bigint, p_cost_micro bigint) returns void
language sql security definer set search_path = public as $$
  insert into public.ai_own_usage as u (user_id, day, model, requests, input_tokens, output_tokens, cost_micro)
  values (p_user, (now() at time zone 'Asia/Ho_Chi_Minh')::date, p_model, 1, p_input, p_output, p_cost_micro)
  on conflict (user_id, day, model) do update set
    requests = u.requests + 1,
    input_tokens = u.input_tokens + excluded.input_tokens,
    output_tokens = u.output_tokens + excluded.output_tokens,
    cost_micro = u.cost_micro + excluded.cost_micro;
$$;
revoke all on function public.ai_own_usage_record(uuid, text, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.ai_own_usage_record(uuid, text, bigint, bigint, bigint) to service_role;
