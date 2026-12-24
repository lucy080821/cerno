import { PLAN_LIMITS } from "@/lib/limits";
import type { SqlResult } from "./sql";

/**
 * Báo cáo cho Data Analyst và BA (`/admin/reports/<id>`). Mỗi khối là MỘT câu SQL chạy qua `admin_run_sql` nên chỉ đọc được
 * các view đã che ở schema `analytics`, và mở được nguyên câu đó trong trình SQL. `{days}` = khoảng ngày (`REPORT_DAYS`).
 * Đổi cách tính một chỉ số thì sửa luôn `METRICS` bên dưới.
 */
export const REPORT_DAYS = [30, 90, 180, 365] as const;

export type Fmt = "num" | "vnd" | "pct" | "hours" | "minutes" | "score" | "text" | "date" | "label";
/** `prev` = tên cột chứa giá trị kỳ trước (chỉ dùng ở khối `kpis`). */
export interface ReportCol { key: string; label: string; fmt?: Fmt; prev?: string; note?: string }
export interface ReportBlock { id: string; title: string; hint?: string; kind: "kpis" | "funnel" | "cohort" | "columns" | "table"; cols: ReportCol[]; sql: string }
export interface Report { id: string; title: string; sub: string; blocks: ReportBlock[] }

/** Mã trong dữ liệu → chữ hiện trên giao diện (cột `label`). Không có thì hiện nguyên mã. */
export const CODE_LABEL: Record<string, string> = {
  signed_up: "Đăng ký", connected: "Kết nối tài khoản", uploaded: "Tải video hoặc ảnh", published: "Đăng bài thành công", first_payment: "Trả tiền", paid: "Đã trả",
  direct: "Không rõ nguồn", pending: "Chờ thanh toán", cancelled: "Đã huỷ", failed: "Lỗi",
  video: "Tải video", image: "Tải ảnh", ai_read: "AI đọc video", subtitles: "Phụ đề", carousel: "Bài nhiều ảnh", story: "Story", ai_chat: "Hỏi AI",
  power: "Dùng nhiều (từ 10 bài)", regular: "Dùng đều (3 đến 9 bài)", light: "Dùng ít (1 đến 2 bài)", idle: "Chưa đăng bài nào",
  free: "Miễn phí", idea: "Góp ý", bug: "Báo lỗi", praise: "Khen", other: "Khác",
  google: "Google", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", linkedin: "LinkedIn",
};

// Hoạt động thật của người dùng: kết nối tài khoản, tải media, soạn bài, hỏi AI.
const ACTIVITY = `activity as (
  select created_by as user_id, workspace_id, created_at as at from media
  union all select created_by, workspace_id, created_at from posts
  union all select created_by, workspace_id, created_at from connections
  union all select user_id, workspace_id, created_at from ai_chats
)`;

// Mốc đầu tiên của từng người, tính trên workspace họ làm chủ.
const FIRSTS = `firsts as (
  select u.id, u.created_at as signed_up, coalesce(nullif(u.signup_source, ''), 'direct') as source,
    (select min(c.created_at) from connections c join workspaces w on w.id = c.workspace_id where w.owner_id = u.id) as connected,
    (select min(m.created_at) from media m join workspaces w on w.id = m.workspace_id where w.owner_id = u.id) as uploaded,
    (select min(p.published_at) from posts p join workspaces w on w.id = p.workspace_id where w.owner_id = u.id and p.status = 'published') as published,
    (select min(p.paid_at) from payments p join workspaces w on w.id = p.workspace_id where w.owner_id = u.id and p.status = 'paid') as paid
  from users u
  where u.created_at >= now() - interval '{days} days'
)`;

// Mỗi lần trả tiền = một kỳ. Trả sớm thì cộng dồn vào ngày còn lại (giống RPC pay_order). Trả lại trong 7 ngày sau khi hết hạn vẫn tính là gia hạn.
const PERIODS = `paid as (
  select *, sum(months) over (partition by workspace_id order by paid_at, id) as cum
  from payments where status = 'paid' and paid_at is not null
),
ends as (
  select *, max(paid_at - make_interval(months => (cum - months)::int)) over (partition by workspace_id order by paid_at, id)
    + make_interval(months => cum::int) as ends_at
  from paid
),
periods as (
  select *,
    lag(ends_at) over (partition by workspace_id order by paid_at, id) as prev_end,
    lead(paid_at) over (partition by workspace_id order by paid_at, id) as next_paid
  from ends
),
labeled as (
  select *,
    case when prev_end is null then 'new' when paid_at <= prev_end + interval '7 days' then 'renewed' else 'returned' end as kind,
    ends_at + interval '7 days' < now() and coalesce(next_paid > ends_at + interval '7 days', true) as churned
  from periods
)`;

const DATA_TABLES: [name: string, latest: string][] = [
  ["users", "created_at"], ["workspaces", "created_at"], ["channels", "created_at"], ["connections", "created_at"], ["media", "created_at"], ["posts", "created_at"],
  ["payments", "created_at"], ["ai_usage", "day"], ["ai_own_usage", "day"], ["ai_chats", "created_at"], ["feedback", "created_at"], ["announcements", "created_at"], ["notification_reads", "read_at"], ["mail_log", "created_at"],
];

export const REPORTS: Report[] = [
  {
    id: "funnel",
    title: "Phễu kích hoạt",
    sub: "Người mới rơi ở bước nào và mất bao lâu để đi tới bước tiếp theo.",
    blocks: [
      {
        id: "steps", kind: "funnel", title: "Từ đăng ký tới trả tiền", hint: "Chỉ tính người đăng ký trong khoảng đã chọn. Mỗi bước đòi hỏi đã qua mọi bước trước.",
        cols: [{ key: "step", label: "Bước", fmt: "label" }, { key: "users", label: "Người", fmt: "num" }, { key: "median_hours", label: "Thời gian từ lúc đăng ký (trung vị)", fmt: "hours" }],
        sql: `with ${FIRSTS}
select s.step, count(*) filter (where s.ok) as users,
  round((percentile_cont(0.5) within group (order by extract(epoch from s.at - f.signed_up) / 3600) filter (where s.ok))::numeric, 1) as median_hours
from firsts f
cross join lateral (values
  (1, 'signed_up', true, signed_up),
  (2, 'connected', connected is not null, connected),
  (3, 'uploaded', connected is not null and uploaded is not null, uploaded),
  (4, 'published', connected is not null and uploaded is not null and published is not null, published),
  (5, 'first_payment', connected is not null and uploaded is not null and published is not null and paid is not null, paid)
) s(n, step, ok, at)
group by s.n, s.step
order by s.n`,
      },
      {
        id: "weekly", kind: "columns", title: "Đăng ký và kích hoạt theo tuần", hint: "Kích hoạt = đăng bài đầu tiên trong 7 ngày sau khi đăng ký. Tuần gần nhất chưa đủ 7 ngày nên còn tăng.",
        cols: [{ key: "week", label: "Tuần bắt đầu", fmt: "date" }, { key: "signups", label: "Đăng ký", fmt: "num" }, { key: "activated", label: "Kích hoạt", fmt: "num" }],
        sql: `with ${FIRSTS}
select to_char(w, 'YYYY-MM-DD') as week, count(f.id) as signups,
  count(*) filter (where f.published < f.signed_up + interval '7 days') as activated
from generate_series(date_trunc('week', now() - interval '{days} days') + interval '1 week', now(), interval '1 week') w
left join firsts f on date_trunc('week', f.signed_up) = w
group by w
order by w`,
      },
      {
        id: "source", kind: "table", title: "Theo nguồn đăng ký",
        cols: [{ key: "source", label: "Nguồn", fmt: "label" }, { key: "signups", label: "Đăng ký", fmt: "num" }, { key: "connected", label: "Kết nối", fmt: "num" }, { key: "published", label: "Đã đăng bài", fmt: "num" }, { key: "paid", label: "Trả tiền", fmt: "num" }, { key: "publish_rate", label: "Tỉ lệ đăng bài", fmt: "pct" }],
        sql: `with ${FIRSTS}
select source, count(*) as signups, count(connected) as connected, count(published) as published, count(paid) as paid,
  round(100.0 * count(published) / count(*), 1) as publish_rate
from firsts
group by source
order by signups desc
limit 20`,
      },
    ],
  },
  {
    id: "retention",
    title: "Giữ chân",
    sub: "Người dùng có quay lại sau tuần đầu không.",
    blocks: [
      {
        id: "active", kind: "kpis", title: "Người dùng hoạt động",
        cols: [
          { key: "dau", label: "Hôm nay", fmt: "num" },
          { key: "wau", label: "7 ngày qua", fmt: "num", prev: "wau_prev" },
          { key: "mau", label: "30 ngày qua", fmt: "num", prev: "mau_prev" },
          { key: "stickiness", label: "Độ gắn bó", fmt: "pct", note: "Hoạt động 7 ngày / 30 ngày" },
        ],
        sql: `with ${ACTIVITY},
n as (
  select count(distinct user_id) filter (where at >= date_trunc('day', now())) as dau,
    count(distinct user_id) filter (where at >= now() - interval '7 days') as wau,
    count(distinct user_id) filter (where at >= now() - interval '14 days' and at < now() - interval '7 days') as wau_prev,
    count(distinct user_id) filter (where at >= now() - interval '30 days') as mau,
    count(distinct user_id) filter (where at >= now() - interval '60 days' and at < now() - interval '30 days') as mau_prev
  from activity
)
select *, round(100.0 * wau / nullif(mau, 0), 1) as stickiness from n`,
      },
      {
        id: "cohort", kind: "cohort", title: "Giữ chân theo tuần đăng ký", hint: "Mỗi ô = tỉ lệ người của nhóm còn hoạt động trong tuần đó. Ô cuối mỗi hàng là tuần chưa hết.",
        cols: [{ key: "cohort", label: "Tuần đăng ký", fmt: "date" }, { key: "size", label: "Người", fmt: "num" }, { key: "week", label: "Tuần", fmt: "num" }, { key: "users", label: "Còn hoạt động", fmt: "num" }],
        sql: `with ${ACTIVITY},
members as (
  select id, date_trunc('week', created_at) as w0 from users where created_at >= date_trunc('week', now() - interval '{days} days')
),
cohorts as (select w0, count(*) as size from members group by w0)
select to_char(c.w0, 'YYYY-MM-DD') as cohort, c.size, n as week, count(m.id) as users
from cohorts c
cross join lateral generate_series(0, least(12, floor(extract(epoch from now() - c.w0) / 604800)::int)) n
left join members m on m.w0 = c.w0 and exists (
  select 1 from activity a
  where a.user_id = m.id and a.at >= c.w0 + n * interval '7 days' and a.at < c.w0 + (n + 1) * interval '7 days'
)
group by c.w0, c.size, n
order by c.w0, n`,
      },
      {
        id: "weekly", kind: "columns", title: "Người dùng hoạt động theo tuần", hint: "Người mới = đăng ký ngay trong tuần đó.",
        cols: [{ key: "week", label: "Tuần bắt đầu", fmt: "date" }, { key: "returning_users", label: "Người cũ quay lại", fmt: "num" }, { key: "new_users", label: "Người mới", fmt: "num" }],
        sql: `with ${ACTIVITY}
select to_char(w, 'YYYY-MM-DD') as week,
  count(distinct u.id) filter (where u.created_at < w) as returning_users,
  count(distinct u.id) filter (where u.created_at >= w) as new_users
from generate_series(date_trunc('week', now() - interval '{days} days'), now(), interval '1 week') w
left join activity a on a.at >= w and a.at < w + interval '7 days'
left join users u on u.id = a.user_id
group by w
order by w`,
      },
    ],
  },
  {
    id: "revenue",
    title: "Biến động doanh thu",
    sub: "Khách mới, gia hạn, quay lại và rời bỏ, tính từ các đơn đã thanh toán.",
    blocks: [
      {
        id: "kpis", kind: "kpis", title: "Trong khoảng đã chọn",
        cols: [
          { key: "revenue", label: "Doanh thu", fmt: "vnd", prev: "revenue_prev" },
          { key: "paying_now", label: "Khách đang trả tiền", fmt: "num", note: "Còn hạn từ đơn đã thanh toán, không tính nâng thủ công" },
          { key: "arpu", label: "Doanh thu / khách", fmt: "vnd" },
          { key: "renewal_rate", label: "Tỉ lệ gia hạn", fmt: "pct", note: "Trong số kỳ đã hết hạn" },
          { key: "churned", label: "Khách rời bỏ", fmt: "num" },
        ],
        sql: `with ${PERIODS}
select
  coalesce(sum(amount_vnd) filter (where paid_at >= now() - interval '{days} days'), 0) as revenue,
  coalesce(sum(amount_vnd) filter (where paid_at >= now() - 2 * interval '{days} days' and paid_at < now() - interval '{days} days'), 0) as revenue_prev,
  count(distinct workspace_id) filter (where ends_at > now()) as paying_now,
  round(sum(amount_vnd) filter (where paid_at >= now() - interval '{days} days')::numeric
    / nullif(count(distinct workspace_id) filter (where paid_at >= now() - interval '{days} days'), 0)) as arpu,
  round(100.0 * count(*) filter (where ends_at between now() - interval '{days} days' and now() - interval '7 days' and not churned)
    / nullif(count(*) filter (where ends_at between now() - interval '{days} days' and now() - interval '7 days'), 0), 1) as renewal_rate,
  count(*) filter (where churned and ends_at >= now() - interval '{days} days') as churned
from labeled`,
      },
      {
        id: "monthly", kind: "columns", title: "Doanh thu theo tháng",
        cols: [{ key: "month", label: "Tháng", fmt: "text" }, { key: "revenue", label: "Doanh thu", fmt: "vnd" }],
        sql: `select to_char(m, 'YYYY-MM') as month, coalesce(sum(p.amount_vnd), 0) as revenue
from generate_series(date_trunc('month', now() - interval '{days} days'), now(), interval '1 month') m
left join payments p on p.status = 'paid' and date_trunc('month', p.paid_at) = m
group by m
order by m`,
      },
      {
        id: "movement", kind: "table", title: "Khách vào và ra mỗi tháng", hint: "Rời bỏ tính vào tháng hết hạn, sau 7 ngày chưa trả lại.",
        cols: [{ key: "month", label: "Tháng", fmt: "text" }, { key: "new_customers", label: "Khách mới", fmt: "num" }, { key: "renewed", label: "Gia hạn", fmt: "num" }, { key: "returned", label: "Khách cũ quay lại", fmt: "num" }, { key: "churned", label: "Rời bỏ", fmt: "num" }, { key: "net", label: "Tăng ròng", fmt: "num" }],
        sql: `with ${PERIODS},
events as (
  select date_trunc('month', paid_at) as m, kind from labeled
  union all select date_trunc('month', ends_at), 'churned' from labeled where churned
)
select to_char(m, 'YYYY-MM') as month,
  count(*) filter (where kind = 'new') as new_customers,
  count(*) filter (where kind = 'renewed') as renewed,
  count(*) filter (where kind = 'returned') as returned,
  count(*) filter (where kind = 'churned') as churned,
  count(*) filter (where kind in ('new', 'returned')) - count(*) filter (where kind = 'churned') as net
from generate_series(date_trunc('month', now() - interval '{days} days'), now(), interval '1 month') m
left join events e using (m)
group by m
order by m desc`,
      },
      {
        id: "orders", kind: "table", title: "Đơn thanh toán theo trạng thái", hint: "Gồm cả đơn gia hạn hệ thống tạo sẵn.",
        cols: [{ key: "status", label: "Trạng thái", fmt: "label" }, { key: "orders", label: "Đơn", fmt: "num" }, { key: "share", label: "Tỉ lệ", fmt: "pct" }, { key: "amount", label: "Số tiền", fmt: "vnd" }, { key: "median_minutes", label: "Thời gian tới lúc trả (trung vị)", fmt: "minutes" }],
        sql: `select status, count(*) as orders, round(100.0 * count(*) / sum(count(*)) over (), 1) as share, sum(amount_vnd) as amount,
  round((percentile_cont(0.5) within group (order by extract(epoch from paid_at - created_at) / 60))::numeric, 1) as median_minutes
from payments
where created_at >= now() - interval '{days} days'
group by status
order by orders desc`,
      },
    ],
  },
  {
    id: "features",
    title: "Mức dùng tính năng",
    sub: "Bao nhiêu workspace dùng từng tính năng và từng nền tảng.",
    blocks: [
      {
        id: "adoption", kind: "table", title: "Theo tính năng", hint: "Tỉ lệ trên số workspace có hoạt động trong khoảng đã chọn.",
        cols: [{ key: "feature", label: "Tính năng", fmt: "label" }, { key: "workspaces", label: "Workspace", fmt: "num" }, { key: "share", label: "Tỉ lệ dùng", fmt: "pct" }, { key: "uses", label: "Lượt dùng", fmt: "num" }],
        sql: `with ${ACTIVITY},
uses as (
  select kind as feature, workspace_id from media where created_at >= now() - interval '{days} days'
  union all select 'ai_read', workspace_id from media where analyzed_at >= now() - interval '{days} days'
  union all select 'subtitles', workspace_id from media where has_subtitles and created_at >= now() - interval '{days} days'
  union all select 'carousel', workspace_id from posts where carousel_extra > 0 and created_at >= now() - interval '{days} days'
  union all select 'story', workspace_id from posts where is_story and created_at >= now() - interval '{days} days'
  union all select 'ai_chat', workspace_id from ai_chats where created_at >= now() - interval '{days} days'
)
select f.feature, count(distinct u.workspace_id) as workspaces,
  round(100.0 * count(distinct u.workspace_id) / nullif((select count(distinct workspace_id) from activity where at >= now() - interval '{days} days'), 0), 1) as share,
  count(u.workspace_id) as uses
from unnest(array['video', 'image', 'ai_read', 'subtitles', 'carousel', 'story', 'ai_chat']) f(feature)
left join uses u using (feature)
group by f.feature
order by workspaces desc, uses desc`,
      },
      {
        id: "platforms", kind: "table", title: "Theo nền tảng",
        cols: [{ key: "platform", label: "Nền tảng", fmt: "label" }, { key: "workspaces", label: "Workspace", fmt: "num" }, { key: "posts", label: "Bài đã đăng", fmt: "num" }, { key: "views", label: "Lượt xem", fmt: "num" }, { key: "median_views", label: "Lượt xem mỗi bài (trung vị)", fmt: "num" }, { key: "engagement", label: "Tương tác / lượt xem", fmt: "pct" }],
        sql: `select platform, count(distinct workspace_id) as workspaces, count(*) as posts, sum(views) as views,
  percentile_cont(0.5) within group (order by views) as median_views,
  round(100 * sum(coalesce(likes, 0) + coalesce(comments, 0) + coalesce(shares, 0)) filter (where views > 0) / nullif(sum(views), 0), 1) as engagement
from posts
where status = 'published' and published_at >= now() - interval '{days} days'
group by platform
order by posts desc`,
      },
      {
        id: "ai", kind: "columns", title: "Lượt dùng Claude theo tuần",
        cols: [{ key: "week", label: "Tuần bắt đầu", fmt: "date" }, { key: "cerno_key", label: "Khoá của Cerno", fmt: "num" }, { key: "own_key", label: "Khoá riêng của người dùng", fmt: "num" }],
        sql: `with calls as (
  select day, requests as cerno, 0 as own from ai_usage
  union all select day, 0, requests from ai_own_usage
)
select to_char(w, 'YYYY-MM-DD') as week, coalesce(sum(cerno), 0) as cerno_key, coalesce(sum(own), 0) as own_key
from generate_series(date_trunc('week', now() - interval '{days} days'), now(), interval '1 week') w
left join calls c on c.day >= w::date and c.day < w::date + 7
group by w
order by w`,
      },
    ],
  },
  {
    id: "posting",
    title: "Chất lượng đăng bài",
    sub: "Bài có lên đúng giờ không, hay lỗi ở đâu, đăng giờ nào nhiều người xem.",
    blocks: [
      {
        id: "kpis", kind: "kpis", title: "Trong khoảng đã chọn",
        cols: [
          { key: "published", label: "Bài đã đăng", fmt: "num", prev: "published_prev" },
          { key: "failed", label: "Bài lỗi", fmt: "num" },
          { key: "success_rate", label: "Tỉ lệ thành công", fmt: "pct", note: "Đã đăng / (đã đăng + lỗi)" },
          { key: "median_delay", label: "Độ trễ (trung vị)", fmt: "minutes", note: "Giờ lên bài so với giờ hẹn" },
          { key: "overdue", label: "Quá giờ chưa đăng", fmt: "num", note: "Hẹn đã qua hơn 1 giờ" },
        ],
        sql: `with p as (
  select *, status = 'published' and published_at >= now() - interval '{days} days' as done,
    status = 'failed' and updated_at >= now() - interval '{days} days' as bad
  from posts
)
select count(*) filter (where done) as published,
  count(*) filter (where status = 'published' and published_at >= now() - 2 * interval '{days} days' and published_at < now() - interval '{days} days') as published_prev,
  count(*) filter (where bad) as failed,
  round(100.0 * count(*) filter (where done) / nullif(count(*) filter (where done or bad), 0), 1) as success_rate,
  round((percentile_cont(0.5) within group (order by greatest(0, extract(epoch from published_at - scheduled_at) / 60)) filter (where done and scheduled_at is not null))::numeric, 1) as median_delay,
  count(*) filter (where status = 'scheduled' and scheduled_at < now() - interval '1 hour') as overdue
from p`,
      },
      {
        id: "weekly", kind: "columns", title: "Đã đăng và lỗi theo tuần",
        cols: [{ key: "week", label: "Tuần bắt đầu", fmt: "date" }, { key: "published", label: "Đã đăng", fmt: "num" }, { key: "failed", label: "Lỗi", fmt: "num" }],
        sql: `select to_char(w, 'YYYY-MM-DD') as week, count(*) filter (where p.status = 'published') as published, count(*) filter (where p.status = 'failed') as failed
from generate_series(date_trunc('week', now() - interval '{days} days'), now(), interval '1 week') w
left join posts p on p.status in ('published', 'failed')
  and date_trunc('week', case when p.status = 'published' then p.published_at else p.updated_at end) = w
group by w
order by w`,
      },
      {
        id: "platforms", kind: "table", title: "Theo nền tảng",
        cols: [{ key: "platform", label: "Nền tảng", fmt: "label" }, { key: "published", label: "Đã đăng", fmt: "num" }, { key: "failed", label: "Lỗi", fmt: "num" }, { key: "success_rate", label: "Tỉ lệ thành công", fmt: "pct" }, { key: "retried", label: "Phải thử lại", fmt: "num" }],
        sql: `select platform, count(*) filter (where status = 'published') as published, count(*) filter (where status = 'failed') as failed,
  round(100.0 * count(*) filter (where status = 'published') / count(*), 1) as success_rate,
  count(*) filter (where attempts > 1) as retried
from posts
where status in ('published', 'failed') and coalesce(published_at, updated_at) >= now() - interval '{days} days'
group by platform
order by success_rate, failed desc`,
      },
      {
        id: "errors", kind: "table", title: "Lỗi hay gặp nhất",
        cols: [{ key: "platform", label: "Nền tảng", fmt: "label" }, { key: "error", label: "Lỗi", fmt: "text" }, { key: "posts", label: "Bài", fmt: "num" }, { key: "workspaces", label: "Workspace", fmt: "num" }, { key: "last_seen", label: "Gần nhất", fmt: "date" }],
        sql: `select platform, left(last_error, 160) as error, count(*) as posts, count(distinct workspace_id) as workspaces, to_char(max(updated_at), 'YYYY-MM-DD') as last_seen
from posts
where status = 'failed' and updated_at >= now() - interval '{days} days'
group by 1, 2
order by posts desc
limit 15`,
      },
      {
        id: "hours", kind: "table", title: "Giờ đăng và lượt xem", hint: "Chỉ tính bài đã có số liệu. Dưới khoảng 20 bài mỗi khung giờ thì chưa nên kết luận.",
        cols: [{ key: "hours", label: "Khung giờ", fmt: "text" }, { key: "posts", label: "Bài", fmt: "num" }, { key: "median_views", label: "Lượt xem mỗi bài (trung vị)", fmt: "num" }, { key: "avg_views", label: "Trung bình", fmt: "num" }],
        sql: `select lpad((h * 3)::text, 2, '0') || ':00 - ' || lpad((h * 3 + 2)::text, 2, '0') || ':59' as hours, count(*) as posts,
  percentile_cont(0.5) within group (order by views) as median_views, round(avg(views)) as avg_views
from (select floor(extract(hour from published_at) / 3)::int as h, views from posts
  where status = 'published' and views is not null and published_at >= now() - interval '{days} days') p
group by h
order by h`,
      },
    ],
  },
  {
    id: "customers",
    title: "Khách hàng",
    sub: "Nhóm khách, ai sắp rời bỏ, ai nên mời nâng gói và họ phàn nàn gì.",
    blocks: [
      {
        id: "segments", kind: "table", title: "Nhóm theo mức dùng", hint: "Theo số bài đăng thành công trong khoảng đã chọn.",
        cols: [{ key: "segment", label: "Nhóm", fmt: "label" }, { key: "workspaces", label: "Workspace", fmt: "num" }, { key: "share", label: "Tỉ lệ", fmt: "pct" }, { key: "paid", label: "Gói Trả phí", fmt: "num" }, { key: "posts", label: "Bài đã đăng", fmt: "num" }],
        sql: `with w as (
  select w.id, w.plan = 'paid' and (w.plan_until is null or w.plan_until > now()) as is_paid,
    count(p.id) as n
  from workspaces w
  left join posts p on p.workspace_id = w.id and p.status = 'published' and p.published_at >= now() - interval '{days} days'
  group by w.id, w.plan, w.plan_until
)
select case when n >= 10 then 'power' when n >= 3 then 'regular' when n >= 1 then 'light' else 'idle' end as segment,
  count(*) as workspaces, round(100.0 * count(*) / sum(count(*)) over (), 1) as share, count(*) filter (where is_paid) as paid, sum(n) as posts
from w
group by 1
order by min(n) desc`,
      },
      {
        id: "risk", kind: "table", title: "Khách trả phí có nguy cơ rời bỏ", hint: "Gói còn hạn nhưng không hoạt động từ 14 ngày trở lên.",
        cols: [{ key: "owner", label: "Chủ workspace", fmt: "text" }, { key: "workspace_id", label: "Mã workspace", fmt: "text" }, { key: "last_active", label: "Hoạt động gần nhất", fmt: "date" }, { key: "idle_days", label: "Số ngày im lặng", fmt: "num" }, { key: "plan_until", label: "Gói hết hạn", fmt: "date" }],
        sql: `with ${ACTIVITY}
select u.email_masked as owner, w.id as workspace_id, to_char(max(a.at), 'YYYY-MM-DD') as last_active,
  floor(extract(epoch from now() - coalesce(max(a.at), w.created_at)) / 86400) as idle_days, to_char(w.plan_until, 'YYYY-MM-DD') as plan_until
from workspaces w
join users u on u.id = w.owner_id
left join activity a on a.workspace_id = w.id
where w.plan = 'paid' and (w.plan_until is null or w.plan_until > now())
group by w.id, w.created_at, w.plan_until, u.email_masked
having coalesce(max(a.at), w.created_at) < now() - interval '14 days'
order by idle_days desc
limit 50`,
      },
      {
        id: "upsell", kind: "table", title: "Nên mời nâng gói", hint: "Gói Miễn phí đã dùng từ 80% dung lượng.",
        cols: [{ key: "owner", label: "Chủ workspace", fmt: "text" }, { key: "workspace_id", label: "Mã workspace", fmt: "text" }, { key: "storage_pct", label: "Dung lượng đã dùng", fmt: "pct" }, { key: "media", label: "Video và ảnh", fmt: "num" }, { key: "posts", label: "Bài đã đăng", fmt: "num" }],
        sql: `select u.email_masked as owner, w.id as workspace_id,
  round(100.0 * sum(coalesce(m.size_bytes, 0) + coalesce(m.subtitled_size, 0)) / ${PLAN_LIMITS.free.storageBytes}, 1) as storage_pct, count(*) as media,
  (select count(*) from posts p where p.workspace_id = w.id and p.status = 'published') as posts
from workspaces w
join users u on u.id = w.owner_id
join media m on m.workspace_id = w.id
where not (w.plan = 'paid' and (w.plan_until is null or w.plan_until > now()))
group by w.id, u.email_masked
having sum(coalesce(m.size_bytes, 0) + coalesce(m.subtitled_size, 0)) >= 0.8 * ${PLAN_LIMITS.free.storageBytes}
order by storage_pct desc
limit 50`,
      },
      {
        id: "feedback", kind: "table", title: "Góp ý", hint: "Nội dung góp ý không hiện ở đây vì có thể chứa thông tin cá nhân.",
        cols: [{ key: "kind", label: "Loại", fmt: "label" }, { key: "total", label: "Số góp ý", fmt: "num" }, { key: "open", label: "Chưa xử lý", fmt: "num" }, { key: "avg_rating", label: "Điểm trung bình (trên 5)", fmt: "score" }],
        sql: `select kind, count(*) as total, count(*) filter (where status <> 'done') as open, round(avg(rating), 1) as avg_rating
from feedback
where created_at >= now() - interval '{days} days'
group by kind
order by total desc`,
      },
    ],
  },
  {
    id: "dictionary",
    title: "Từ điển chỉ số",
    sub: "Mỗi chỉ số nghĩa là gì, tính thế nào, để cả nhóm hiểu giống nhau.",
    blocks: [
      {
        id: "tables", kind: "table", title: "Độ tươi của dữ liệu", hint: "Bảng im lặng lâu bất thường là dấu hiệu dữ liệu ngừng ghi.",
        cols: [{ key: "table_name", label: "Bảng", fmt: "text" }, { key: "rows", label: "Số dòng", fmt: "num" }, { key: "latest", label: "Dòng mới nhất", fmt: "date" }, { key: "last_7_days", label: "Thêm trong 7 ngày", fmt: "num" }],
        sql: DATA_TABLES.map(([t, c], i) => `${i ? "union all " : ""}select '${t}'${i ? "" : " as table_name"}, count(*)${i ? "" : " as rows"}, to_char(max(${c}), 'YYYY-MM-DD')${i ? "" : " as latest"}, count(*) filter (where ${c} >= now() - interval '7 days')${i ? "" : " as last_7_days"} from ${t}`).join("\n"),
      },
    ],
  },
];

export const METRICS: { name: string; means: string; how: string; report: string }[] = [
  { name: "Kích hoạt", means: "Người mới đã thấy được giá trị của Cerno.", how: "Đăng bài đầu tiên thành công trong 7 ngày sau khi đăng ký.", report: "funnel" },
  { name: "Tỉ lệ qua bước", means: "Phần người đi tiếp từ bước trước trong phễu.", how: "Người ở bước này chia người ở bước ngay trước.", report: "funnel" },
  { name: "Hoạt động", means: "Người dùng thật sự làm việc, không chỉ mở trang.", how: "Có ít nhất một lần kết nối tài khoản, tải media, soạn bài hoặc hỏi AI.", report: "retention" },
  { name: "Giữ chân tuần N", means: "Người cũ còn quay lại sau N tuần.", how: "Người của nhóm có hoạt động trong tuần thứ N chia tổng người của nhóm. Tuần 0 là tuần đăng ký.", report: "retention" },
  { name: "Độ gắn bó", means: "Người dùng trong tháng quay lại đều tới mức nào.", how: "Người hoạt động 7 ngày qua chia 30 ngày qua.", report: "retention" },
  { name: "Khách đang trả tiền", means: "Workspace còn hạn nhờ đơn đã thanh toán.", how: "Cộng dồn số tháng đã trả. Không tính nâng gói thủ công và đợt dùng thử.", report: "revenue" },
  { name: "Gia hạn", means: "Khách trả tiếp cho kỳ sau.", how: "Trả trước khi hết hạn hoặc trong 7 ngày sau đó. Trễ hơn thì tính là Khách cũ quay lại.", report: "revenue" },
  { name: "Rời bỏ", means: "Khách không trả tiếp.", how: "Đã hết hạn hơn 7 ngày mà chưa có đơn mới, tính vào tháng hết hạn.", report: "revenue" },
  { name: "Tỉ lệ gia hạn", means: "Khả năng giữ khách trả tiền.", how: "Số kỳ được trả tiếp chia số kỳ đã hết hạn trong khoảng đã chọn, bỏ 7 ngày gần nhất.", report: "revenue" },
  { name: "Tỉ lệ dùng tính năng", means: "Tính năng phổ biến tới đâu.", how: "Workspace có dùng tính năng chia workspace có hoạt động.", report: "features" },
  { name: "Tỉ lệ đăng thành công", means: "Độ tin cậy của việc đăng bài.", how: "Bài đã đăng chia tổng bài đã đăng và bài lỗi. Bài nháp, đã huỷ không tính.", report: "posting" },
  { name: "Độ trễ đăng bài", means: "Bài lên muộn bao lâu so với giờ hẹn.", how: "Giờ lên bài trừ giờ hẹn, lên sớm tính là 0. Lấy trung vị.", report: "posting" },
];

export const findReport = (id: string): Report | undefined => REPORTS.find((r) => r.id === id);
/** Chỉ nhận khoảng ngày trong danh sách nên ghép thẳng vào câu SQL được. */
export const reportDays = (raw: unknown): number => REPORT_DAYS.find((d) => String(d) === String(raw)) ?? 90;
export const reportSql = (b: ReportBlock, days: number): string => b.sql.replaceAll("{days}", String(days));

export type Row = Record<string, unknown>;
export const toRows = (r: Pick<SqlResult, "columns" | "rows">): Row[] => r.rows.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]])));

/** Dòng (nhóm, tuần, người) → bảng giữ chân; `null` = tuần đó chưa tới. */
export function pivotCohort(rows: Row[]): { cohort: string; size: number; cells: (number | null)[] }[] {
  const width = Math.max(0, ...rows.map((r) => Number(r.week) + 1));
  const map = new Map<string, { cohort: string; size: number; cells: (number | null)[] }>();
  for (const r of rows) {
    const key = String(r.cohort);
    const c = map.get(key) ?? { cohort: key, size: Number(r.size), cells: Array<number | null>(width).fill(null) };
    c.cells[Number(r.week)] = Number(r.users);
    map.set(key, c);
  }
  return [...map.values()];
}
