import { NextResponse } from "next/server";
import { getAccessToken } from "@/lib/oauth/store";
import { PLATFORMS, PLATFORM_PROVIDER } from "@/lib/publish/types";
import { avatarUrlFor, cachedAvatar, fetchAvatarImage, rememberAvatar } from "@/lib/server/publish/avatar";
import { guard } from "@/lib/server/publish/http";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROVIDERS = new Set<string>(PLATFORMS.map((p) => PLATFORM_PROVIDER[p]));
const limiter = createRateLimiter(120, 60_000);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ảnh đại diện của một tài khoản đăng bài đã kết nối (proxy, nhớ 6 giờ). Không có ảnh thì 404 để giao diện hiện chữ cái đầu. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new NextResponse(null, { status: 404 });
  const auth = await guard(req, { limiter });
  if (auth instanceof NextResponse) return auth;
  // Đọc qua RLS: chỉ kết nối thuộc workspace của người đang xem.
  const { data: c } = await auth.supabase
    .from("oauth_connections")
    .select("id, provider, account_id, status")
    .eq("id", id)
    .eq("workspace_id", auth.workspaceId)
    .maybeSingle();
  if (!c || !PROVIDERS.has(c.provider as string)) return new NextResponse(null, { status: 404 });

  let img = cachedAvatar(id);
  if (img === undefined) {
    img = null;
    if (c.status !== "revoked") {
      await ensureRuntimeConfig();
      try {
        const token = await getAccessToken(createAdminClient(), id);
        const url = await avatarUrlFor(c.provider as string, c.account_id as string, token);
        if (url) img = await fetchAvatarImage(url);
      } catch {
        img = null;
      }
    }
    rememberAvatar(id, img);
  }
  if (!img) return new NextResponse(null, { status: 404, headers: { "cache-control": "private, max-age=600" } });
  return new NextResponse(Buffer.from(img.bytes), {
    headers: { "content-type": img.type, "cache-control": "private, max-age=21600", "x-content-type-options": "nosniff" },
  });
}
