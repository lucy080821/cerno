import { adminFor } from "@/lib/server/admin/guard";
import { can } from "@/lib/admin/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AnnouncementRow } from "@/lib/notifications";
import { Denied, PageHead } from "@/components/admin/ui";
import { AnnouncementsPanel } from "@/components/admin/AnnouncementsPanel";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const admin = await adminFor("notify.view");
  if (!admin) return <Denied />;
  const { data, error } = await createAdminClient().rpc("admin_announcements");
  if (error) console.warn("[admin] admin_announcements:", error.message);
  return (
    <>
      <PageHead title="Gửi thông báo" sub="Gửi tin tới chuông thông báo trong app của người dùng." />
      {error ? <p className={`${s.msg} ${s.msgBad}`}>Chưa tải được danh sách tin. Kiểm tra migration 0053_notifications.sql đã chạy chưa.</p> : <AnnouncementsPanel rows={(data ?? []) as AnnouncementRow[]} canEdit={can(admin, "notify.edit")} />}
    </>
  );
}
