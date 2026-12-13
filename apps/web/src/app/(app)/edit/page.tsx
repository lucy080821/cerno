import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { EditView } from "@/components/publish/EditView";
import { AppShell } from "../AppShell";

export const dynamic = "force-dynamic";

/** Sửa video là tính năng riêng (thanh bên): chọn video trong thư viện hoặc tải video mới, sửa rồi lưu thành video mới. Cùng subdomain với Đăng bài. */
export default async function EditPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if ((await headers()).get("x-vertical") !== "social") notFound();
  return (
    <AppShell title="Sửa video">
      <EditView />
    </AppShell>
  );
}
