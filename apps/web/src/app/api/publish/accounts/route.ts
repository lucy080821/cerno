import { NextResponse } from "next/server";
import { getProvider } from "@/lib/oauth/registry";
import { deleteConnection, getAccessToken } from "@/lib/oauth/store";
import { stateSecret } from "@/lib/oauth/state";
import { PLATFORMS, PLATFORM_PROVIDER, providerPlatform, type AccountItem, type Platform } from "@/lib/publish/types";
import { creatorInfo } from "@/lib/publish/publishers/tiktok";
import { listYoutubeCategories, listYoutubePlaylists } from "@/lib/publish/publishers/youtube";
import { YT_MANAGE } from "@/lib/oauth/google-publish";
import { guard, jsonError } from "@/lib/server/publish/http";
import { listChannels } from "@/lib/server/publish/channels";
import { forgetAvatar } from "@/lib/server/publish/avatar";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROVIDERS = PLATFORMS.map((p) => PLATFORM_PROVIDER[p]);

/**
 * Tài khoản đăng bài đã kết nối (Fanpage, kênh YouTube, TikTok) + nền tảng nào đã được cấu hình trên máy chủ.
 * `?creator=<id kết nối TikTok>`: hỏi TikTok `creator_info` (tên, avatar, quyền xem được phép...) cho màn soạn bài.
 */
export async function GET(req: Request) {
  await ensureRuntimeConfig();
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const creator = new URL(req.url).searchParams.get("creator");
  if (creator) {
    const admin = createAdminClient();
    const { data: c } = await admin.from("oauth_connections").select("id, provider").eq("id", creator).eq("workspace_id", auth.workspaceId).maybeSingle();
    if (!c || c.provider !== "tiktok") return jsonError("Không tìm thấy tài khoản TikTok", 404);
    try {
      const token = await getAccessToken(admin, c.id as string);
      const info = await creatorInfo(token);
      return "error" in info ? jsonError(info.error, 502) : NextResponse.json({ creator: info });
    } catch {
      return jsonError("Kết nối TikTok đã hết hạn, hãy kết nối lại.", 401);
    }
  }
  const yt = new URL(req.url).searchParams.get("youtube");
  if (yt) {
    // Playlist + danh mục của kênh YouTube đã kết nối, cho màn soạn bài.
    const admin = createAdminClient();
    const { data: c } = await admin.from("oauth_connections").select("id, provider, scopes").eq("id", yt).eq("workspace_id", auth.workspaceId).maybeSingle();
    if (!c || c.provider !== PLATFORM_PROVIDER.youtube) return jsonError("Không tìm thấy kênh YouTube", 404);
    let token: string;
    try {
      token = await getAccessToken(admin, c.id as string);
    } catch {
      return jsonError("Kết nối YouTube đã hết hạn, hãy kết nối lại.", 401);
    }
    const [pl, categories] = await Promise.all([listYoutubePlaylists(token), listYoutubeCategories(token)]);
    const canAdd = Array.isArray(c.scopes) && (c.scopes as string[]).includes(YT_MANAGE);
    return NextResponse.json({
      playlists: "playlists" in pl ? pl.playlists : [],
      playlistError: "error" in pl ? pl.error : null,
      needsReconnect: ("error" in pl && !!pl.needsReconnect) || !canAdd,
      canAddToPlaylist: canAdd,
      categories,
    });
  }
  const q = (cols: string) => auth.supabase.from("oauth_connections").select(cols).eq("workspace_id", auth.workspaceId).in("provider", PROVIDERS).order("created_at", { ascending: true });
  type Row = { id: string; provider: string; account_id: string; account_name: string | null; status: string; last_error: string | null; channel_id?: string | null };
  let res = await q("id, provider, account_id, account_name, status, last_error, channel_id");
  // Chưa chạy migration 0042: chưa có cột kênh.
  if (res.error?.code === "42703") res = await q("id, provider, account_id, account_name, status, last_error");
  if (res.error) return jsonError("Không tải được tài khoản", 500);
  const data = (res.data ?? []) as unknown as Row[];
  const channels = await listChannels(createAdminClient(), auth.workspaceId);
  const channelName = new Map((channels ?? []).map((c) => [c.id, c.name]));
  // Hạn quyền của nền tảng không tự làm mới (LinkedIn). Cột này KHÔNG cấp cho người dùng (column grant) nên đọc bằng service role,
  // chỉ các kết nối vừa đọc qua RLS ở trên.
  const refreshless = (data ?? []).filter((r) => getProvider(r.provider as string)?.refreshless).map((r) => r.id as string);
  const expires = new Map<string, string | null>();
  if (refreshless.length) {
    const { data: ex } = await createAdminClient()
      .from("oauth_connections")
      .select("id, access_expires_at")
      .eq("workspace_id", auth.workspaceId)
      .in("id", refreshless);
    for (const r of ex ?? []) expires.set(r.id as string, (r.access_expires_at as string | null) ?? null);
  }
  const accounts: AccountItem[] = (data ?? []).map((r) => ({
    id: r.id as string,
    platform: providerPlatform(r.provider as string)!,
    accountId: r.account_id as string,
    accountName: (r.account_name as string | null) ?? null,
    status: r.status as AccountItem["status"],
    lastError: (r.last_error as string | null) ?? null,
    channelId: r.channel_id ?? null,
    channelName: r.channel_id ? (channelName.get(r.channel_id) ?? null) : null,
    // Nền tảng không tự làm mới quyền (LinkedIn): mốc phải kết nối lại.
    reconnectBy: expires.get(r.id as string) ?? null,
  }));
  let keyOk = true;
  try {
    stateSecret(process.env);
  } catch {
    keyOk = false;
  }
  const configured = Object.fromEntries(PLATFORMS.map((p) => [p, keyOk && !!getProvider(PLATFORM_PROVIDER[p])?.configured(process.env)])) as Record<Platform, boolean>;
  return NextResponse.json({ accounts, configured, channels });
}

/** Ngắt một tài khoản đăng bài. Bài đã hẹn giờ trên tài khoản đó sẽ báo lỗi "chưa chọn tài khoản". */
export async function DELETE(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const admin = createAdminClient();
  const { data: c } = await admin.from("oauth_connections").select("provider").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (!c || !PROVIDERS.includes(c.provider as string)) return jsonError("Không tìm thấy tài khoản", 404);
  await deleteConnection(admin, auth.workspaceId, id);
  forgetAvatar(id);
  return NextResponse.json({ ok: true });
}
