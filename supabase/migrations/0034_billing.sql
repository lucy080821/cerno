-- Thanh toán gói Trả phí qua PayOS (trả trước theo tháng, KHÔNG tự trừ tiền). CHẠY SAU 0033.
-- Hạn dùng: workspaces.plan_until. plan = 'paid' và plan_until NULL = nâng cấp thủ công cũ (không hết hạn).
-- Hết hạn thì cron đưa về 'free'. Chỉ service role ghi các bảng/cột này; người dùng chỉ đọc.

alter table public.workspaces add column if not exists plan_until timestamptz;
-- Đã gửi email nhắc gia hạn cho kỳ có hạn `plan_until` này chưa (để không gửi lặp).
alter table public.workspaces add column if not exists plan_reminded_for timestamptz;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- Mã đơn gửi cho PayOS (số nguyên). Duy nhất để webhook tìm đúng đơn.
  order_code bigint not null unique,
  amount_vnd integer not null check (amount_vnd > 0),
  months integer not null default 1 check (months between 1 and 12),
  provider text not null default 'payos',
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled', 'failed')),
  checkout_url text,
  provider_ref text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

alter table public.payments enable row level security;
create index if not exists payments_workspace on public.payments (workspace_id, created_at desc);
create policy payments_read on public.payments for select using (public.is_member(workspace_id));
-- Không có policy ghi: chỉ service role (API) tạo và cập nhật đơn.

-- Đánh dấu đơn ĐÃ TRẢ và gia hạn gói, trong một giao dịch. Chỉ đổi khi đơn còn 'pending' nên webhook gọi lại nhiều lần
-- không cộng thêm tháng. Trả về workspace_id nếu vừa được kích hoạt, null nếu đơn không tồn tại hoặc đã xử lý rồi.
create or replace function public.pay_order(p_order bigint, p_amount integer, p_ref text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  pay public.payments%rowtype;
begin
  update public.payments
     set status = 'paid', paid_at = now(), provider_ref = p_ref
   where order_code = p_order and status = 'pending' and amount_vnd = p_amount
   returning * into pay;
  if not found then
    return null;
  end if;
  -- Cộng dồn từ hạn hiện tại (nếu còn) hoặc từ bây giờ (nếu đã hết hạn / chưa có).
  update public.workspaces
     set plan = 'paid',
         plan_until = greatest(coalesce(plan_until, now()), now()) + make_interval(months => pay.months),
         plan_reminded_for = null
   where id = pay.workspace_id;
  return pay.workspace_id;
end $$;
revoke execute on function public.pay_order(bigint, integer, text) from public, anon, authenticated;

-- Đưa các gói đã hết hạn về miễn phí. Trả về số workspace bị hạ.
create or replace function public.expire_paid_plans()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.workspaces set plan = 'free', plan_reminded_for = null
   where plan = 'paid' and plan_until is not null and plan_until < now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.expire_paid_plans() from public, anon, authenticated;
