import { NextResponse } from "next/server";
import { z } from "zod";
import { deletePending, loadPending } from "@/lib/oauth/pending";
import { saveConnection } from "@/lib/oauth/store";
import { OAuthError } from "@/lib/oauth/types";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Danh sách Fanpage chờ chọn sau khi đăng nhập Facebook (chỉ tên + id, KHÔNG trả token). */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const p = await loadPending(createAdminClient(), { id, workspaceId: auth.workspaceId, userId: auth.user.id });
  if (!p) return jsonError("Phiên chọn Page đã hết hạn. Hãy kết nối lại.", 404);
  return NextResponse.json({ provider: p.provider, accounts: p.accounts.map((a) => ({ id: a.accountId, name: a.accountName })) });
}

const Input = z.object({ id: z.string().uuid(), accountIds: z.array(z.string().min(1).max(200)).max(50) });

/** Lưu các Page người dùng đã tick thành kết nối (mỗi Page một kết nối), rồi xoá bản lưu tạm. */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const admin = createAdminClient();
  const p = await loadPending(admin, { id: parsed.data.id, workspaceId: auth.workspaceId, userId: auth.user.id });
  if (!p) return jsonError("Phiên chọn Page đã hết hạn. Hãy kết nối lại.", 404);
  const chosen = p.accounts.filter((a) => parsed.data.accountIds.includes(a.accountId));
  // Mỗi kênh chỉ có một tài khoản cho mỗi nền tảng: đăng nhập một lần chỉ nối được MỘT Page vào kênh đã chọn.
  if (p.channelId && chosen.length > 1) return jsonError("Mỗi kênh chỉ có một tài khoản cho mỗi nền tảng. Hãy chọn một Page; muốn nối thêm Page khác, hãy thêm kênh mới.", 400);
  let saved = 0;
  try {
    for (const a of chosen) {
      await saveConnection(admin, {
        workspaceId: auth.workspaceId,
        userId: auth.user.id,
        provider: p.provider,
        account: { accountId: a.accountId, accountName: a.accountName },
        tokens: a.tokens,
        channelId: p.channelId,
      });
      saved++;
    }
  } catch (e) {
    await deletePending(admin, parsed.data.id);
    return jsonError(e instanceof OAuthError ? e.message : "Không lưu được kết nối", e instanceof OAuthError ? e.status : 500, { saved, ...(e instanceof OAuthError && e.code === "plan_limit" ? { code: "plan_limit" } : {}) });
  }
  await deletePending(admin, parsed.data.id);
  return NextResponse.json({ saved });
}
