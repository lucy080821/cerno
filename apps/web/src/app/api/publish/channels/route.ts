import { NextResponse } from "next/server";
import { z } from "zod";
import { cleanChannelName, createChannel, listChannels } from "@/lib/server/publish/channels";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIGRATION = "Kênh cần chạy migration 0042_social_channels.sql trên Supabase.";
const Name = z.object({ name: z.string().max(200).optional() });

/** Danh sách kênh của workspace (mỗi kênh gồm các tài khoản nhiều nền tảng của một thương hiệu). */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const channels = await listChannels(createAdminClient(), auth.workspaceId);
  if (!channels) return jsonError(MIGRATION, 409, { migrationNeeded: true });
  return NextResponse.json({ channels });
}

/** Tạo kênh mới (còn trong hạn mức của gói). */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Name.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const made = await createChannel(createAdminClient(), auth.workspaceId, parsed.data.name ?? "");
  if ("violation" in made) return jsonError(made.violation.message, 403, { code: made.violation.code });
  if ("error" in made) return made.error === "migration" ? jsonError(MIGRATION, 409, { migrationNeeded: true }) : jsonError("Không tạo được kênh", 500);
  return NextResponse.json({ channel: made.channel });
}

/** Đổi tên kênh. */
export async function PATCH(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const parsed = Name.safeParse(await readJson(req));
  const name = cleanChannelName(parsed.success ? parsed.data.name : "");
  if (!parsed.success || !name || !/^[0-9a-f-]{36}$/i.test(id)) return jsonError("Tên kênh không hợp lệ", 400);
  const { data, error } = await createAdminClient().from("social_channels").update({ name }).eq("id", id).eq("workspace_id", auth.workspaceId).select("id, name").maybeSingle();
  if (error) return jsonError("Không đổi được tên", 500);
  if (!data) return jsonError("Không tìm thấy kênh", 404);
  return NextResponse.json({ channel: data });
}

/** Xoá kênh. Chỉ xoá được khi kênh không còn tài khoản (ngắt kết nối từng tài khoản trước, để thu hồi quyền ở nền tảng). */
export async function DELETE(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonError("Không tìm thấy kênh", 404);
  const admin = createAdminClient();
  const { count } = await admin.from("oauth_connections").select("id", { count: "exact", head: true }).eq("workspace_id", auth.workspaceId).eq("channel_id", id);
  if ((count ?? 0) > 0) return jsonError("Kênh còn tài khoản đã kết nối. Hãy ngắt kết nối các tài khoản trước khi xoá kênh.", 409);
  const { error } = await admin.from("social_channels").delete().eq("id", id).eq("workspace_id", auth.workspaceId);
  if (error) return jsonError("Không xoá được kênh", 500);
  return NextResponse.json({ ok: true });
}
