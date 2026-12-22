import { SettingsView } from "@/components/settings/SettingsView";
import { AppShell } from "../AppShell";
import { requirePageUser } from "../page-user";

export const dynamic = "force-dynamic";

/** Cài đặt của app media: `?s=` chọn mục (chung, đăng bài, AI và thương hiệu, thông báo, gói, tài khoản). */
export default async function SettingsPage() {
  const { user, name } = await requirePageUser();
  return (
    <AppShell userName={name} title="Cài đặt">
      <SettingsView name={(user.user_metadata?.full_name as string | undefined) ?? ""} email={user.email ?? ""} google={user.app_metadata?.provider === "google"} />
    </AppShell>
  );
}
