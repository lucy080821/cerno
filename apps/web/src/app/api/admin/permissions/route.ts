import { NextResponse } from "next/server";
import { adminApi } from "@/lib/server/admin/guard";
import { audit } from "@/lib/server/admin/audit";
import { saveConfig } from "@/lib/server/admin/data";
import { loadOverrides } from "@/lib/server/admin/permissions";
import { parseOverrides, ROLE_PERMS_KEY } from "@/lib/admin/roles";
import { readJson } from "@/lib/server/read-body";

export const dynamic = "force-dynamic";

/** Lưu phân quyền theo vai trò (chỉ owner). Body: { before, after }; `before` là bản người sửa đang thấy, khác bản đang lưu thì từ chối để không đè lên thay đổi của người khác. */
export async function PUT(request: Request) {
  const g = await adminApi(request, "team.manage");
  if ("response" in g) return g.response;
  const b = (await readJson(request)) as { before?: unknown; after?: unknown } | null;
  const before = parseOverrides(b?.before);
  const after = parseOverrides(b?.after);
  if (!before || !after) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  const current = await loadOverrides();
  // current = null là bản lưu hỏng hoặc không đọc được: cho lưu đè để còn sửa lại được.
  if (current && JSON.stringify(current) !== JSON.stringify(before)) return NextResponse.json({ error: "Phân quyền vừa được người khác đổi. Tải lại trang rồi sửa tiếp." }, { status: 409 });
  if (!(await saveConfig(ROLE_PERMS_KEY, JSON.stringify(after)))) return NextResponse.json({ error: "Không lưu được. Kiểm tra migration 0032 (app_config)." }, { status: 500 });
  await audit(g.admin, "permissions.set", ROLE_PERMS_KEY, { before: current, after });
  return NextResponse.json({ ok: true });
}
