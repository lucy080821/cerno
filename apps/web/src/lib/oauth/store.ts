import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, encrypt } from "@/lib/server/crypto";
import { getProvider } from "./registry";
import { isChannelProvider } from "@/lib/plan";
import { channelBelongs } from "@/lib/server/publish/channels";
import { OAuthError, type AccountInfo, type TokenSet } from "./types";

/** Làm mới access token khi còn dưới ngưỡng này trước lúc hết hạn. */
const SKEW_MS = 60_000;
/** Khớp bộ chặn ở migration 0036 (trước đó 0030: 10). */
const MAX_CONNECTIONS = 20;

export interface ConnectionInfo {
  id: string;
  provider: string;
  account_id: string;
  account_name: string | null;
  status: "active" | "revoked";
  last_error: string | null;
  last_synced_at: string | null;
}

/** Lưu (hoặc cập nhật) một kết nối. Lần cấp quyền lại mà Google không trả refresh token thì giữ token cũ. */
export async function saveConnection(
  admin: SupabaseClient,
  args: { workspaceId: string; userId: string; provider: string; account: AccountInfo; tokens: TokenSet; channelId?: string | null },
): Promise<string> {
  const { workspaceId, userId, provider, account, tokens } = args;
  const { data: existing } = await admin
    .from("oauth_connections")
    .select("id, refresh_token_enc")
    .eq("workspace_id", workspaceId)
    .eq("provider", provider)
    .eq("account_id", account.accountId)
    .maybeSingle();
  const refreshless = !!getProvider(provider)?.refreshless;
  // Nhà cung cấp không cấp refresh token (LinkedIn): lưu access token vào chỗ đó, kết nối lại thì thay bằng token mới.
  const refreshEnc = tokens.refreshToken
    ? encrypt(tokens.refreshToken)
    : refreshless
      ? encrypt(tokens.accessToken)
      : (existing?.refresh_token_enc as string | undefined);
  if (!refreshEnc) throw new OAuthError("Nhà cung cấp không trả quyền truy cập lâu dài. Hãy thử kết nối lại và đồng ý mọi quyền.", "failed");
  const row = {
    workspace_id: workspaceId,
    created_by: userId,
    provider,
    account_id: account.accountId,
    account_name: account.accountName,
    scopes: tokens.scopes,
    refresh_token_enc: refreshEnc,
    access_token_enc: encrypt(tokens.accessToken),
    access_expires_at: new Date(tokens.expiresAt).toISOString(),
    status: "active",
    last_error: null,
    updated_at: new Date().toISOString(),
  };
  // Kênh: mỗi kênh chỉ có một tài khoản cho mỗi nền tảng (migration 0042). Bỏ qua khi chưa có bảng kênh.
  let channelId: string | null = null;
  if (isChannelProvider(provider) && args.channelId) {
    const ok = await channelBelongs(admin, workspaceId, args.channelId);
    if (ok === false) throw new OAuthError("Không tìm thấy kênh này.", "failed", 404);
    if (ok) {
      const { data: taken } = await admin.from("oauth_connections").select("id").eq("channel_id", args.channelId).eq("provider", provider).maybeSingle();
      if (taken && taken.id !== existing?.id) throw new OAuthError("Kênh này đã có tài khoản của nền tảng đó. Hãy ngắt kết nối tài khoản cũ hoặc chọn kênh khác.", "failed", 409);
      channelId = args.channelId;
    }
  }
  if (existing) {
    // Kết nối lại tài khoản đã có: giữ kênh cũ, trừ khi người dùng chọn kênh khác.
    const { error } = await admin.from("oauth_connections").update({ ...row, ...(channelId ? { channel_id: channelId } : {}) }).eq("id", existing.id as string);
    if (error) throw new OAuthError("Không lưu được kết nối.", "failed", 500);
    return existing.id as string;
  }
  const { count } = await admin.from("oauth_connections").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  if ((count ?? 0) >= MAX_CONNECTIONS) throw new OAuthError(`Đã đạt giới hạn ${MAX_CONNECTIONS} tài khoản kết nối.`, "failed", 403);
  const { data, error } = await admin.from("oauth_connections").insert({ ...row, ...(channelId ? { channel_id: channelId } : {}) }).select("id").single();
  if (error) throw new OAuthError("Không lưu được kết nối.", "failed", 500);
  return data.id as string;
}

/**
 * Access token còn hạn của một kết nối (tự làm mới bằng refresh token và ghi lại). Người dùng đã thu hồi quyền thì đánh dấu
 * `revoked` và ném `OAuthError("revoked")`: người gọi dừng đồng bộ, giao diện nhắc kết nối lại.
 */
export async function getAccessToken(admin: SupabaseClient, connectionId: string, env: Record<string, string | undefined> = process.env, f?: typeof fetch): Promise<string> {
  const { data: row } = await admin
    .from("oauth_connections")
    .select("id, provider, status, refresh_token_enc, access_token_enc, access_expires_at")
    .eq("id", connectionId)
    .maybeSingle();
  if (!row) throw new OAuthError("Không tìm thấy kết nối.", "failed", 404);
  if (row.status === "revoked") throw new OAuthError("Quyền truy cập đã bị thu hồi. Hãy kết nối lại.", "revoked", 401);
  const provider = getProvider(row.provider as string);
  if (!provider) throw new OAuthError("Nhà cung cấp không được hỗ trợ.", "failed", 400);

  const expires = row.access_expires_at ? Date.parse(row.access_expires_at as string) : 0;
  if (row.access_token_enc && expires - Date.now() > SKEW_MS) {
    try {
      return decrypt(row.access_token_enc as string);
    } catch {
      /* khoá đổi hoặc dữ liệu hỏng: làm mới bên dưới */
    }
  }
  try {
    const tokens = await provider.refresh({ refreshToken: decrypt(row.refresh_token_enc as string), env, f });
    await admin
      .from("oauth_connections")
      .update({
        access_token_enc: encrypt(tokens.accessToken),
        access_expires_at: new Date(tokens.expiresAt).toISOString(),
        // Một số nhà cung cấp xoay vòng refresh token: có token mới thì lưu.
        ...(tokens.refreshToken ? { refresh_token_enc: encrypt(tokens.refreshToken) } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", connectionId);
    return tokens.accessToken;
  } catch (e) {
    if (e instanceof OAuthError && e.code === "revoked") {
      await admin.from("oauth_connections").update({ status: "revoked", last_error: e.message.slice(0, 300), updated_at: new Date().toISOString() }).eq("id", connectionId);
    }
    throw e;
  }
}

/** Xoá kết nối (và thu hồi quyền ở nhà cung cấp, làm hết sức). Dữ liệu đã đồng bộ vào các nguồn được giữ nguyên. */
export async function deleteConnection(admin: SupabaseClient, workspaceId: string, connectionId: string): Promise<boolean> {
  const { data: row } = await admin.from("oauth_connections").select("id, provider, refresh_token_enc").eq("id", connectionId).eq("workspace_id", workspaceId).maybeSingle();
  if (!row) return false;
  const provider = getProvider(row.provider as string);
  if (provider?.revoke) {
    try {
      await provider.revoke({ token: decrypt(row.refresh_token_enc as string) });
    } catch {
      /* làm hết sức */
    }
  }
  await admin.from("oauth_connections").delete().eq("id", connectionId).eq("workspace_id", workspaceId);
  return true;
}

/** Thu hồi quyền ở nhà cung cấp cho MỌI kết nối do người dùng này tạo (dùng khi xoá tài khoản; bản ghi xoá theo workspace). */
export async function revokeAllForUser(admin: SupabaseClient, userId: string): Promise<void> {
  const { data } = await admin.from("oauth_connections").select("provider, refresh_token_enc").eq("created_by", userId);
  for (const row of data ?? []) {
    const provider = getProvider(row.provider as string);
    if (!provider?.revoke) continue;
    try {
      await provider.revoke({ token: decrypt(row.refresh_token_enc as string) });
    } catch {
      /* làm hết sức */
    }
  }
}
