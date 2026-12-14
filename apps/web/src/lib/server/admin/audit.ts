import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OkAdmin } from "./guard";

/** Ghi nhật ký thao tác của admin. Không bao giờ làm hỏng thao tác chính; không ghi bí mật. */
export async function audit(admin: OkAdmin, action: string, target: string | null, detail: Record<string, unknown> = {}): Promise<void> {
  try {
    await createAdminClient().from("admin_audit_log").insert({ actor_id: admin.userId, actor_email: admin.email, action, target, detail });
  } catch (e) {
    console.warn("[admin-audit]", e instanceof Error ? e.message : "error");
  }
}
