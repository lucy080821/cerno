"use client";

import { createClient } from "@/lib/supabase/client";
import s from "./admin.module.css";

/** Thoát phiên ở trình duyệt này để đăng nhập trang quản trị bằng email khác (phiên dùng chung nên cerno.cloud cũng thoát theo). */
export function SwitchAccount() {
  const go = async () => {
    await createClient().auth.signOut({ scope: "local" });
    window.location.reload();
  };
  return <button type="button" className={`${s.btn} ${s.btnLine}`} onClick={go}>Đăng nhập bằng tài khoản khác</button>;
}
