import { Fragment } from "react";
import { PagedRows } from "@/components/ui/Pager";
import Link from "next/link";
import { headers } from "next/headers";
import { isVerticalId } from "@/lib/verticals/registry";
import { alertsCopy } from "@/lib/verticals/notify-copy";
import { sourcesForVertical } from "@/lib/notify/vertical-scope";
import { NotifyManager } from "@/components/notify/NotifyManager";
import { PageHead, Panel, Pill, Stat, StatGrid, type Tone } from "@/components/notify/notify-ui";
import { STATE_LABELS, groupRules, stateKey } from "@/lib/notify/alert-form";
import { AppShell } from "../AppShell";
import { ownDashboards, requirePageUser, vnTime, workspaceIds } from "../page-user";
import ui from "@/components/notify/notify-ui.module.css";

export const dynamic = "force-dynamic";

interface RuleRow {
  id: string; name: string; dashboard_id: string | null; metric: { sourceId?: string } | null; enabled: boolean; snooze_until: string | null;
  last_state: "ok" | "firing" | "error" | "insufficient"; last_triggered_at: string | null; last_error: string | null;
}

const TONE: Record<string, Tone> = { firing: "bad", error: "warn", ok: "good", snoozed: "warn", insufficient: "mute", disabled: "mute" };

const COLS = "id, name, dashboard_id, metric, enabled, snooze_until, last_state, last_triggered_at, last_error";

/**
 * Cảnh báo của cửa hàng (đọc dữ liệu bán hàng đa kênh, không gắn dashboard) và các cảnh báo gắn dashboard đã tạo trước đó (vẫn chạy).
 * Cài đặt ngay tại trang, không cần mở editor hay chọn dashboard.
 */
export default async function AlertsPage() {
  const { supabase, user, name } = await requirePageUser();
  const wsIds = await workspaceIds(supabase, user.id);
  const dashboards = await ownDashboards(supabase, wsIds);
  const names = new Map(dashboards.map((d) => [d.id, d.name]));
  let rules: RuleRow[] = [];
  let unavailable = false;
  const all = wsIds.length ? await supabase.from("alert_rules").select(COLS).in("workspace_id", wsIds).order("created_at", { ascending: false }) : { data: [], error: null };
  if (!all.error) rules = (all.data ?? []) as RuleRow[];
  else if (dashboards.length) {
    // Chưa chạy migration 0025 (chưa có cột workspace_id): đọc các cảnh báo gắn dashboard như trước.
    const old = await supabase.from("alert_rules").select(COLS).in("dashboard_id", dashboards.map((d) => d.id)).order("created_at", { ascending: false });
    if (old.error) unavailable = true;
    else rules = (old.data ?? []) as RuleRow[];
  } else unavailable = true;
  // Subdomain: luật theo cửa hàng chỉ hiện khi đọc nguồn của subdomain này (đơn hàng ở ecom, nguồn khác ở ad/social/digital).
  const h = (await headers()).get("x-vertical");
  const vertical = isVerticalId(h) ? h : null;
  const copy = alertsCopy(vertical);
  if (wsIds.length && rules.some((r) => !r.dashboard_id)) {
    const { data: srcs } = await supabase.from("data_sources").select("id, spreadsheet_id, sheet_name").in("workspace_id", wsIds);
    const visible = new Set(sourcesForVertical((srcs ?? []) as { id: string; spreadsheet_id: string | null; sheet_name: string | null }[], vertical).map((x) => x.id));
    rules = rules.filter((r) => r.dashboard_id || visible.has(r.metric?.sourceId ?? ""));
  }
  const now = new Date();
  const keys = rules.map((r) => stateKey(r, now));
  const count = (...ks: string[]) => keys.filter((k) => ks.includes(k)).length;
  const firing = count("firing");
  const attention = count("error", "insufficient", "snoozed");
  // Cảnh báo theo cửa hàng được quản lý ở khung bên dưới; bảng này chỉ liệt kê các cảnh báo gắn dashboard (sửa ở dashboard).
  const linked = rules.filter((r) => r.dashboard_id);

  return (
    <AppShell userName={name} title="Cảnh báo" desc={copy.desc}>
      <div className={ui.page}>
        <PageHead icon="bell" title="Cảnh báo" desc={copy.desc} action={<a href="#manage" className={ui.cta}>Tạo cảnh báo</a>} />
        {unavailable && <div className={ui.warn}><span>Chưa đọc được danh sách cảnh báo: cần chạy migration <code>0012_reports_alerts.sql</code> và <code>0025_workspace_notify.sql</code> trên Supabase.</span></div>}
        <StatGrid>
          <Stat label="Tổng cảnh báo" value={rules.length} note="đã cài đặt" tone="brand" />
          <Stat label="Đang báo" value={firing} note={firing ? "cần xem ngay" : "chưa có gì bất thường"} tone={firing ? "bad" : "mute"} />
          <Stat label="Bình thường" value={count("ok")} note="số liệu trong ngưỡng" tone="good" />
          <Stat label="Cần chú ý" value={attention} note="lỗi, thiếu dữ liệu hoặc tạm hoãn" tone={attention ? "warn" : "mute"} />
        </StatGrid>
        {linked.length > 0 && (
          <Panel title="Cảnh báo gắn với dashboard" aside={`${linked.length} cảnh báo`}>
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead><tr><th>Cảnh báo</th><th>Dashboard</th><th>Trạng thái</th><th>Lần báo gần nhất</th><th /></tr></thead>
                <tbody>
                  {groupRules(linked, now).map(({ group, rules }) => (
                    <Fragment key={group.id}>
                      <tr className={ui.groupRow}><td colSpan={5}><b>{group.title}</b><span>{`${rules.length}`}</span></td></tr>
                      <PagedRows colSpan={5}>
                      {rules.map((r) => {
                        const key = stateKey(r, now);
                        return (
                          <tr key={r.id} className={key === "firing" ? ui.rowAlert : ""}>
                            <td><b data-i18n-skip>{r.name}</b>{r.last_error && <span className={ui.cellSub} data-i18n-skip>{r.last_error}</span>}</td>
                            <td data-i18n-skip>{names.get(r.dashboard_id as string) ?? "Dashboard"}</td>
                            <td><Pill tone={TONE[key] ?? "mute"}>{STATE_LABELS[key]}</Pill></td>
                            <td className={ui.muted}>{vnTime(r.last_triggered_at)}</td>
                            <td className={ui.r}><Link href={`/editor/${r.dashboard_id}?open=alerts`} className={ui.linkBtn}>Mở dashboard</Link></td>
                          </tr>
                        );
                      })}
                      </PagedRows>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}
        <NotifyManager kind="alerts" vertical={vertical} />
      </div>
    </AppShell>
  );
}
