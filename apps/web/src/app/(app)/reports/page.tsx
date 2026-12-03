import Link from "next/link";
import { PagedRows } from "@/components/ui/Pager";
import { headers } from "next/headers";
import { isVerticalId } from "@/lib/verticals/registry";
import { reportsCopy } from "@/lib/verticals/notify-copy";
import { NotifyManager } from "@/components/notify/NotifyManager";
import { Avatar, PageHead, Panel, Pill, Stat, StatGrid } from "@/components/notify/notify-ui";
import { scheduleLabel } from "@/lib/notify/format";
import { AppShell } from "../AppShell";
import { ownDashboards, requirePageUser, vnTime, workspaceIds } from "../page-user";
import ui from "@/components/notify/notify-ui.module.css";

export const dynamic = "force-dynamic";

interface SubRow {
  id: string; dashboard_id: string | null; recipient_email: string; recipient_name: string; enabled: boolean;
  frequency: "daily" | "weekly" | "monthly"; weekday: number | null; month_day: number | null; hour_vn: number;
  next_run_at: string | null; last_sent_at: string | null; last_error: string | null;
  /** Subdomain đặt báo cáo theo workspace (migration 0028); null/ecom = bán hàng. */
  vertical?: string | null;
}

const COLS = "id, dashboard_id, recipient_email, recipient_name, enabled, frequency, weekday, month_day, hour_vn, next_run_at, last_sent_at, last_error";

/**
 * Báo cáo định kỳ qua email của cửa hàng (số liệu bán hàng đa kênh, không gắn dashboard) và các báo cáo gắn dashboard đã tạo trước đó (vẫn chạy).
 * Đặt lịch/sửa ngay tại trang, không cần mở editor hay chọn dashboard.
 */
export default async function ReportsPage() {
  const { supabase, user, name } = await requirePageUser();
  const wsIds = await workspaceIds(supabase, user.id);
  const dashboards = await ownDashboards(supabase, wsIds);
  const names = new Map(dashboards.map((d) => [d.id, d.name]));
  let subs: SubRow[] = [];
  let unavailable = false;
  const all = wsIds.length ? await supabase.from("report_subscriptions").select("*").in("workspace_id", wsIds).order("created_at", { ascending: false }) : { data: [], error: null };
  if (!all.error) subs = (all.data ?? []) as SubRow[];
  else if (dashboards.length) {
    // Chưa chạy migration 0025 (chưa có cột workspace_id): đọc các báo cáo gắn dashboard như trước.
    const old = await supabase.from("report_subscriptions").select(COLS).in("dashboard_id", dashboards.map((d) => d.id)).order("created_at", { ascending: false });
    if (old.error) unavailable = true;
    else subs = (old.data ?? []) as SubRow[];
  } else unavailable = true;

  // Subdomain: báo cáo theo workspace chỉ hiện ở subdomain đã đặt nó (bán hàng ở ecom/host gốc); báo cáo gắn dashboard hiện ở mọi nơi.
  const h = (await headers()).get("x-vertical");
  const vertical = isVerticalId(h) && h !== "ecom" ? h : null;
  const copy = reportsCopy(vertical);
  subs = subs.filter((r) => r.dashboard_id || ((r.vertical && r.vertical !== "ecom" ? r.vertical : null) === vertical));

  const active = subs.filter((r) => r.enabled);
  const next = active.map((r) => r.next_run_at).filter((x): x is string => !!x).sort()[0] ?? null;
  // Báo cáo theo cửa hàng được quản lý ở khung bên dưới; bảng này chỉ liệt kê các báo cáo gắn dashboard (sửa ở dashboard).
  const linked = subs.filter((r) => r.dashboard_id);

  return (
    <AppShell userName={name} title="Báo cáo định kỳ" desc={copy.desc}>
      <div className={ui.page}>
        <PageHead icon="mail" title="Báo cáo định kỳ" desc={copy.desc} action={<a href="#manage" className={ui.cta}>Đặt lịch báo cáo</a>} />
        {unavailable && <div className={ui.warn}><span>Chưa đọc được danh sách báo cáo: cần chạy migration <code>0012_reports_alerts.sql</code> và <code>0025_workspace_notify.sql</code> trên Supabase.</span></div>}
        <StatGrid>
          <Stat label="Người nhận" value={subs.length} note="đã đăng ký" tone="brand" />
          <Stat label="Đang gửi" value={active.length} note="theo lịch đã đặt" tone="good" />
          <Stat label="Tạm dừng" value={subs.length - active.length} note="không gửi cho tới khi bật lại" tone="mute" />
          <Stat label="Lần gửi tới" value={<span data-i18n-skip style={{ fontSize: "1.25rem" }}>{vnTime(next)}</span>} note="sớm nhất, giờ Việt Nam" tone="warn" />
        </StatGrid>
        {linked.length > 0 && (
          <Panel title="Báo cáo gắn với dashboard" aside={`${linked.length} người nhận`}>
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead><tr><th>Người nhận</th><th>Dashboard</th><th>Lịch gửi</th><th>Lần gửi gần nhất</th><th>Lần gửi tới</th><th /></tr></thead>
                <tbody>
                  <PagedRows colSpan={6}>
                  {linked.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className={ui.cellMain}>
                          <Avatar name={r.recipient_name || r.recipient_email} />
                          <div><b data-i18n-skip>{r.recipient_name || r.recipient_email}</b>{r.recipient_name && <span className={ui.cellSub} data-i18n-skip>{r.recipient_email}</span>}</div>
                        </div>
                      </td>
                      <td data-i18n-skip>{names.get(r.dashboard_id as string) ?? "Dashboard"}</td>
                      <td>{r.enabled ? <Pill tone="good">{scheduleLabel(r)}</Pill> : <Pill tone="mute">Đã tắt</Pill>}</td>
                      <td className={ui.muted}>{vnTime(r.last_sent_at)}{r.last_error && <span className={ui.cellSub} data-i18n-skip>{r.last_error}</span>}</td>
                      <td className={ui.muted}>{r.enabled ? vnTime(r.next_run_at) : "—"}</td>
                      <td className={ui.r}><Link href={`/editor/${r.dashboard_id}?open=reports`} className={ui.linkBtn}>Mở dashboard</Link></td>
                    </tr>
                  ))}
                  </PagedRows>
                </tbody>
              </table>
            </div>
          </Panel>
        )}
        <NotifyManager kind="reports" vertical={vertical} />
      </div>
    </AppShell>
  );
}
