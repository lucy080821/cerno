import type { ReactNode } from "react";
import { getAdminState } from "@/lib/server/admin/guard";
import { AdminShell } from "@/components/admin/AdminShell";
import { MfaGate } from "@/components/admin/MfaGate";
import { SwitchAccount } from "@/components/admin/SwitchAccount";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { LogoMark } from "@/components/Logo";
import { LoginCard } from "@/app/login/LoginCard";
import login from "@/app/login/login.module.css";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

function siteRoot(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "") || "https://cerno.cloud";
}

function Gate({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={s.root} data-theme="light">
      <div className={s.gate}>
        <div className={s.gateCard}>
          <LogoMark size={34} />
          <h1>{title}</h1>
          {children}
          <SwitchAccount />
        </div>
      </div>
    </div>
  );
}

/** Cổng truy cập: chỉ khi đăng nhập + nằm trong admin_users + đã qua TOTP mới thấy giao diện; các trang con còn tự kiểm quyền lần nữa. */
export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const st = await getAdminState();
  if (st.status === "anon") {
    return (
      <main className={login.wrap}>
        <LangSwitch floating />
        <LoginCard adminRoot={siteRoot()} />
      </main>
    );
  }
  if (st.status === "not_admin") {
    return (
      <Gate title="Không có quyền truy cập">
        <p>Tài khoản {st.email} chưa được cấp quyền quản trị. Liên hệ chủ sở hữu để được thêm vào danh sách admin.</p>
      </Gate>
    );
  }
  if (st.status === "need_approval") {
    return (
      <Gate title="Thiết bị chưa được duyệt">
        <p>Tài khoản {st.email} chưa có thiết bị xác thực được chủ sở hữu duyệt (hoặc có thiết bị lạ). Nhờ chủ sở hữu mở cửa sổ đăng ký thiết bị cho bạn, rồi tải lại trang.</p>
      </Gate>
    );
  }
  if (st.status === "need_enroll") {
    return (
      <Gate title="Đăng ký thiết bị xác thực">
        <p>Chủ sở hữu đã mở cửa sổ đăng ký thiết bị cho bạn trong thời gian ngắn. Thiết lập một lần, thiết bị sẽ được khoá vào tài khoản.</p>
        <p>Đang đăng nhập bằng <b data-i18n-skip>{st.email}</b></p>
        <MfaGate mode="enroll" />
      </Gate>
    );
  }
  if (st.status === "need_mfa") {
    return (
      <Gate title="Xác thực hai lớp">
        <p>Đang đăng nhập bằng <b data-i18n-skip>{st.email}</b></p>
        <MfaGate mode="verify" factorId={st.factorId} />
      </Gate>
    );
  }
  return (
    <AdminShell email={st.email} role={st.role} perms={st.perms} name={st.name} avatarUrl={st.avatarUrl}>
      {children}
    </AdminShell>
  );
}
