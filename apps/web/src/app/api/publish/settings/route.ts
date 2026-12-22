import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBrand, parseMediaSettings } from "@/lib/publish/media-settings";
import { listChannels } from "@/lib/server/publish/channels";
import { guard, jsonError, missingTable, readJson } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cài đặt của workspace (trang Cài đặt). Chưa chạy migration 0051 thì trả mặc định. */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const [{ data, error }, channels] = await Promise.all([
    auth.supabase.from("media_settings").select("settings").eq("workspace_id", auth.workspaceId).maybeSingle(),
    listChannels(createAdminClient(), auth.workspaceId),
  ]);
  if (error && !missingTable(error)) return jsonError("Không tải được cài đặt.", 500);
  return NextResponse.json({ settings: parseMediaSettings(data?.settings), channels: channels ?? [], ...(error ? { migrationNeeded: true } : {}) });
}

const Raw = z.record(z.unknown());
/** Mỗi lần chỉ lưu MỘT mục, các mục khác giữ nguyên. `parse*` cắt độ dài và bỏ giá trị lạ. */
const Input = z.union([
  z.object({ times: Raw }).strict(),
  z.object({ mail: Raw }).strict(),
  z.object({ brand: Raw, channelId: z.string().uuid().optional() }).strict(),
]);

export async function PUT(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const v = parsed.data;
  const admin = createAdminClient();
  // shortcut: đọc rồi ghi cả JSON, hai người cùng lưu một lúc thì lượt sau thắng; cần gộp trong SQL nếu nhiều người cùng sửa.
  const { data, error: readErr } = await admin.from("media_settings").select("settings").eq("workspace_id", auth.workspaceId).maybeSingle();
  if (readErr) return missingTable(readErr) ? jsonError("Cần chạy migration 0051_media_settings.sql trên Supabase.", 409, { migrationNeeded: true }) : jsonError("Không lưu được cài đặt.", 500);
  const cur = parseMediaSettings(data?.settings);
  let next: unknown;
  if ("brand" in v && v.channelId) {
    const ids = new Set((await listChannels(admin, auth.workspaceId))?.map((c) => c.id));
    if (!ids.has(v.channelId)) return jsonError("Không tìm thấy kênh", 404);
    // Tiện thể bỏ hồ sơ của kênh đã xoá.
    const kept = Object.entries(cur.channels).filter(([id]) => ids.has(id));
    next = { ...cur, channels: { ...Object.fromEntries(kept), [v.channelId]: parseBrand(v.brand) } };
  } else next = { ...cur, ...v };
  const settings = parseMediaSettings(next);
  const { error } = await admin.from("media_settings").upsert({ workspace_id: auth.workspaceId, settings, updated_at: new Date().toISOString() }, { onConflict: "workspace_id" });
  if (error) return jsonError("Không lưu được cài đặt.", 500);
  return NextResponse.json({ settings });
}
