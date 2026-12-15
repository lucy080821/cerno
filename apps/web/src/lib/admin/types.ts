export interface DayPoint { day: string; n: number }
export interface Overview {
  generated_at: string;
  days: number;
  workspaces: { total: number; paid: number; free: number; expiring_7d: number; expired: number; paid_never_expire: number };
  revenue: {
    total: number; last_30d: number; prev_30d: number; paid_orders: number; pending_orders: number; paying_workspaces: number; repeat_workspaces: number;
    by_month: { month: string; amount: number; orders: number }[];
    recent: { order_code: number; workspace: string | null; amount: number; months: number; status: string; at: string }[];
  };
  users: { total: number; new_7d: number; new_30d: number; active_1d: number; active_7d: number; active_30d: number; signups: DayPoint[] };
  funnel: { signed_up: number; connected: number; uploaded: number; composed: number; published: number; paid_ever: number };
  usage: {
    videos: number; images: number; posts: number; posts_by_status: Record<string, number>;
    posts_by_platform: { platform: string; total: number; published: number; failed: number }[];
    uploads: DayPoint[]; published_series: DayPoint[];
    scheduled_upcoming: number; failed_7d: number; stuck: number; overdue: number;
    recent_failures: { platform: string; error: string; at: string }[]; ai_analyzed: number;
  };
  ai: { requests_month: number; cost_micro_month: number; users_month: number; cost_micro_total: number; by_provider: { provider: string; requests: number; cost_micro: number }[] };
  infra: {
    media_bytes: number; bucket_bytes: number; bucket_objects: number; db_bytes: number;
    connections: { provider: string; active: number; revoked: number; error: number }[]; notify_failed_7d: number;
  };
  top_workspaces: { id: string; name: string; plan: string; bytes: number; videos: number }[];
}
export interface WorkspaceRow {
  id: string; name: string; owner_email: string | null; plan: string; plan_until: string | null; created_at: string;
  videos: number; storage_bytes: number; channels: number; posts: number; published: number; last_post_at: string | null;
  /** Phút lời thoại đã nhận dạng tháng này (ước tính, bằng key dùng chung); thêm ở máy chủ, không từ RPC. */
  stt_minutes?: number;
}
export interface AdminMember { user_id: string; email: string; role: string; created_at: string }
export interface AuditRow { id: number; actor_email: string | null; action: string; target: string | null; detail: Record<string, unknown>; created_at: string }
