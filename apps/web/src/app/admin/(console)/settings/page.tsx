import { adminFor } from "@/lib/server/admin/guard";
import { loadAudit, loadConfig, loadTeam, loadTrial } from "@/lib/server/admin/data";
import { can } from "@/lib/admin/roles";
import { trialDaysLeft } from "@/lib/admin/trial";
import { SIGNUP_NOTIFY_KEY, signupEmails } from "@/lib/admin/signup-notify";
import { mailConfigured } from "@/lib/server/mail";
import { Denied, PageHead, Tabs } from "@/components/admin/ui";
import { TrialForm } from "@/components/admin/TrialForm";
import { SignupNotifyForm } from "@/components/admin/SignupNotifyForm";
import { PermissionMatrix } from "@/components/admin/PermissionMatrix";
import { loadOverrides } from "@/lib/server/admin/permissions";
import { TeamPanel } from "@/components/admin/TeamPanel";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { fmtDateTime } from "@/lib/admin/format";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

const ALL_TABS = [
  { key: "trial", label: "Dùng thử", perm: "settings.view" as const },
  { key: "signup", label: "Báo người dùng mới", perm: "settings.view" as const },
  { key: "team", label: "Đội ngũ admin", perm: "settings.view" as const },
  { key: "roles", label: "Phân quyền", perm: "settings.view" as const },
  { key: "audit", label: "Nhật ký thao tác", perm: "audit.view" as const },
  { key: "security", label: "Bảo mật", perm: "settings.view" as const },
];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("settings.view");
  if (!admin) return <Denied />;
  const raw = (await searchParams).tab;
  const tabs = ALL_TABS.filter((t) => can(admin, t.perm));
  const tab = tabs.find((t) => t.key === (Array.isArray(raw) ? raw[0] : raw))?.key ?? "trial";
  await ensureRuntimeConfig();
  return (
    <>
      <PageHead title="Cài đặt" sub="Đợt dùng thử, email báo người dùng mới, đội ngũ quản trị, phân quyền, nhật ký và bảo mật." />
      <Tabs items={tabs.map((t) => ({ href: `/admin/settings?tab=${t.key}`, label: t.label }))} current={`/admin/settings?tab=${tab}`} />
      {tab === "trial" ? <TrialTab canEdit={can(admin, "trial.edit")} /> : null}
      {tab === "signup" ? <SignupTab canEdit={can(admin, "signup.edit")} /> : null}
      {tab === "team" ? <TeamTab selfId={admin.userId} canManage={can(admin, "team.manage")} /> : null}
      {tab === "roles" ? <RolesTab canEdit={can(admin, "team.manage")} /> : null}
      {tab === "audit" ? <AuditTab /> : null}
      {tab === "security" ? <SecurityTab /> : null}
    </>
  );
}

async function TrialTab({ canEdit }: { canEdit: boolean }) {
  const value = await loadTrial();
  const left = trialDaysLeft(value);
  return (
    <div className={s.section}>
      <div className={s.card}>
        <h3>Trạng thái</h3>
        <p className={s.hint} style={{ margin: 0 }}>
          {left === null ? "Đang TẮT: mỗi workspace dùng đúng gói của nó (Miễn phí 1 kênh/300 MB, Trả phí 5 kênh/20 GB)." : `Đang BẬT tới hết ngày ${value} (còn ${left} ngày): mọi workspace được dùng hạn mức gói Trả phí.`}
        </p>
      </div>
      <TrialForm initial={value ?? ""} canEdit={canEdit} />
      <p className={s.hint}>Giá trị lưu ở bảng app_config (khoá TRIAL_ALL_PAID_UNTIL), có hiệu lực trong tối đa 1 phút. Tắt = lưu “off” (không xoá dòng, vì tiến trình đang chạy đã nạp giá trị cũ vào bộ nhớ).</p>
    </div>
  );
}

async function SignupTab({ canEdit }: { canEdit: boolean }) {
  const emails = signupEmails(await loadConfig(SIGNUP_NOTIFY_KEY));
  return (
    <div className={s.section}>
      <SignupNotifyForm initial={emails.join(", ")} canEdit={canEdit} />
      {mailConfigured() ? null : <p className={`${s.msg} ${s.msgBad}`}>Máy chủ chưa cấu hình gửi email (MAIL_USER, MAIL_APP_PASSWORD) nên chưa gửi được thông báo.</p>}
      <p className={s.hint}>Mỗi tài khoản mới đăng nhập lần đầu là một email (Việt và Anh), tới sau khoảng 1 đến 2 phút. Vừa bật thì người đăng ký trong 24 giờ qua cũng được báo.</p>
    </div>
  );
}

async function TeamTab({ selfId, canManage }: { selfId: string; canManage: boolean }) {
  const members = await loadTeam();
  return (
    <div className={s.section}>
      <p className={s.hint}>Mỗi vai trò dùng được gì xem ở tab Phân quyền. Mất thiết bị xác thực: khôi phục bằng SQL (xem docs/admin-panel.md).</p>
      <TeamPanel members={members} selfId={selfId} canManage={canManage} />
    </div>
  );
}

async function RolesTab({ canEdit }: { canEdit: boolean }) {
  const [overrides, members] = await Promise.all([loadOverrides(), loadTeam()]);
  return (
    <div className={s.section}>
      <p className={s.hint}>Tích ô để cho vai trò đó dùng tính năng. Muốn đổi vai trò của một người thì sang tab Đội ngũ admin.</p>
      {overrides ? null : <p className={`${s.msg} ${s.msgBad}`}>Không đọc được phân quyền đã lưu nên mọi vai trò khác chủ sở hữu đang bị khoá. Bảng dưới là mặc định.</p>}
      <PermissionMatrix initial={overrides ?? {}} members={members} canEdit={canEdit} />
    </div>
  );
}

async function AuditTab() {
  const rows = await loadAudit();
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead><tr><th>Thời gian</th><th>Người thao tác</th><th>Hành động</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead>
        <tbody>
          {rows.length ? rows.map((r) => (
            <tr key={r.id}>
              <td className={s.muted}>{fmtDateTime(r.created_at)}</td>
              <td>{r.actor_email ?? "—"}</td>
              <td><code>{r.action}</code></td>
              <td>{r.target ?? "—"}</td>
              <td className={s.muted} style={{ maxWidth: 360, wordBreak: "break-word" }}>{JSON.stringify(r.detail)}</td>
            </tr>
          )) : <tr><td colSpan={5} className={s.empty}>Chưa có thao tác nào</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function SecurityTab() {
  return (
    <div className={s.section}>
      <div className={s.card}>
        <h3>Cách trang này được bảo vệ</h3>
        <ul className={s.hint} style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
          <li>Chỉ mở ở admin.cerno.cloud; ở mọi host khác /admin trả 404.</li>
          <li>Phải đăng nhập Cerno, có tên trong danh sách admin và nhập mã 6 số từ ứng dụng trên điện thoại; mã phải nhập lại sau mỗi 8 giờ.</li>
          <li>Thiết bị xác thực là điện thoại của từng admin. Muốn đổi điện thoại: nhờ owner chạy SQL gỡ yếu tố cũ (docs/admin-panel.md), rồi đăng ký lại.</li>
          <li>Mọi thao tác ghi đều kiểm quyền theo vai trò, kiểm cùng nguồn (chống gọi chéo trang) và vào nhật ký.</li>
          <li>Phản hồi không được lưu bộ nhớ đệm và không cho công cụ tìm kiếm lập chỉ mục.</li>
        </ul>
      </div>
    </div>
  );
}
