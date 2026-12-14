import "server-only";
import { cache } from "react";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { totpFresh } from "@/lib/admin/mfa";
import { can, isAdminRole, type AdminPermission, type AdminRole } from "@/lib/admin/roles";

/**
 * Trạng thái truy cập trang quản trị. Ba lớp, thiếu lớp nào cũng không vào được:
 *  1. đăng nhập Supabase (cookie dùng chung .cerno.cloud);
 *  2. có tên trong `admin_users` (chỉ thêm bằng SQL hoặc bởi owner);
 *  3. phiên đã xác thực TOTP (AAL2) trong 8 giờ gần nhất. Chưa đăng ký thiết bị thì phải đăng ký trước.
 * Việc kiểm host (admin.cerno.cloud) làm ở middleware.
 */
export type AdminState =
  | { status: "anon" }
  | { status: "not_admin"; email: string }
  | { status: "need_enroll"; email: string; role: AdminRole }
  | { status: "need_mfa"; email: string; role: AdminRole; factorId: string }
  | { status: "ok"; userId: string; email: string; role: AdminRole };

export const getAdminState = cache(async (): Promise<AdminState> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return { status: "anon" };
  const email = user.email ?? "";
  const { data: row } = await createAdminClient().from("admin_users").select("role").eq("user_id", user.id).maybeSingle();
  if (!row || !isAdminRole(row.role)) return { status: "not_admin", email };
  const role = row.role;
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  // AAL2 chỉ có giá trị 8 giờ kể từ lần nhập mã gần nhất; quá hạn thì hỏi lại mã.
  if (aal?.currentLevel === "aal2" && totpFresh(aal.currentAuthenticationMethods)) return { status: "ok", userId: user.id, email, role };
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp?.[0];
  if (!totp) return { status: "need_enroll", email, role };
  return { status: "need_mfa", email, role, factorId: totp.id };
});

export type OkAdmin = Extract<AdminState, { status: "ok" }>;

/** Cho Server Component: không đủ điều kiện hoặc thiếu quyền thì trả null (trang tự hiện thông báo). */
export async function adminFor(perm: AdminPermission): Promise<OkAdmin | null> {
  const s = await getAdminState();
  return s.status === "ok" && can(s.role, perm) ? s : null;
}

/** Cho route handler: kiểm quyền + chặn gọi chéo origin (CSRF) với phương thức ghi. */
export async function adminApi(request: Request, perm: AdminPermission): Promise<{ admin: OkAdmin } | { response: NextResponse }> {
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host");
    let same = false;
    try {
      same = !!origin && !!host && new URL(origin).host === host;
    } catch {
      same = false;
    }
    if (!same) return { response: NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 }) };
  }
  const s = await getAdminState();
  if (s.status !== "ok") return { response: NextResponse.json({ error: "Chưa đủ điều kiện truy cập." }, { status: 401 }) };
  if (!can(s.role, perm)) return { response: NextResponse.json({ error: "Vai trò của bạn không có quyền này." }, { status: 403 }) };
  return { admin: s };
}
