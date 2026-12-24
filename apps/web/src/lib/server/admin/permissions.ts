import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseOverrides, ROLE_PERMS_KEY, type RoleOverrides } from "@/lib/admin/roles";

/** Phân quyền đang lưu, đọc thẳng DB mỗi lượt để vừa tắt là mất quyền ngay. null = không đọc được hoặc hỏng: nơi gọi phải từ chối, không rơi về mặc định (mặc định có thể rộng hơn). */
export async function loadOverrides(): Promise<RoleOverrides | null> {
  const { data, error } = await createAdminClient().from("app_config").select("value").eq("key", ROLE_PERMS_KEY).maybeSingle();
  if (error) return null;
  if (!data) return {};
  try {
    return parseOverrides(JSON.parse(data.value as string));
  } catch {
    return null;
  }
}
