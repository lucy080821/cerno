import { NextResponse } from "next/server";
import { z } from "zod";
import { isKnownModel } from "@/lib/publish/ai-models";
import { encrypt } from "@/lib/server/crypto";
import { CaptionError, DEFAULT_MODEL, cernoAiAvailable, callAi, loadUserKey } from "@/lib/server/publish/caption-ai";
import { guard, jsonError, missingTable, MIGRATION_MSG, readJson } from "@/lib/server/publish/http";
import { normalizeBaseUrl, UnsafeUrlError } from "@/lib/publish/safe-url";
import { decrypt } from "@/lib/server/crypto";
import { ELEVENLABS_STT_MODEL, loadSharedSttKey, SttError, testSttKey } from "@/lib/server/publish/stt";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limiter = createRateLimiter(10, 60_000);

/** Cài đặt AI của người dùng: KHÔNG bao giờ trả key, chỉ 4 ký tự cuối. */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const { data, error } = await auth.supabase
    .from("ai_user_keys")
    .select("provider, base_url, model, key_hint, updated_at")
    .eq("user_id", auth.user.id)
    .order("updated_at", { ascending: false });
  if (error) return missingTable(error) ? jsonError(MIGRATION_MSG, 409, { migrationNeeded: true }) : jsonError("Không tải được cài đặt AI", 500);
  const sharedStt = !!(await loadSharedSttKey(createAdminClient()).catch(() => null));
  return NextResponse.json({ keys: data ?? [], defaults: DEFAULT_MODEL, sharedStt, cernoAi: await cernoAiAvailable(auth.workspaceId) });
}

const Input = z.object({
  provider: z.enum(["anthropic", "openai", "openai_compatible", "elevenlabs"]),
  model: z.string().trim().min(1).max(100),
  baseUrl: z.string().max(300).optional(),
  /** Bỏ trống khi chỉ đổi model/địa chỉ (giữ key cũ). */
  apiKey: z.string().trim().max(400).optional(),
  /** true = chỉ thử kết nối, không lưu. */
  testOnly: z.boolean().default(false),
});

/** Lưu key (mã hoá). Luôn THỬ gọi một câu ngắn trước khi lưu để báo key sai ngay. */
export async function PUT(req: Request) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { provider, testOnly } = parsed.data;
  // ElevenLabs chỉ dùng để nhận dạng giọng nói: mã model cố định, không cho người dùng tự đặt.
  const model = provider === "elevenlabs" ? ELEVENLABS_STT_MODEL : parsed.data.model;
  if (!isKnownModel(provider, model)) return jsonError("Model không có trong danh sách. Hãy chọn một model.", 400);
  let baseUrl: string | null = null;
  if (provider === "openai_compatible") {
    try {
      baseUrl = normalizeBaseUrl(parsed.data.baseUrl ?? "");
    } catch (e) {
      return jsonError(e instanceof UnsafeUrlError ? e.message : "Địa chỉ không hợp lệ.", 400);
    }
  }
  const admin = createAdminClient();
  let apiKey = parsed.data.apiKey ?? "";
  if (!apiKey) {
    if (provider === "elevenlabs") {
      const { data: row } = await admin.from("ai_user_keys").select("key_enc").eq("user_id", auth.user.id).eq("provider", "elevenlabs").maybeSingle();
      try {
        apiKey = row ? decrypt(row.key_enc as string) : "";
      } catch {
        apiKey = "";
      }
      if (!apiKey) return jsonError("Hãy nhập API key.", 400);
    } else {
      const old = await loadUserKey(admin, auth.user.id, provider);
      if (!old) return jsonError("Hãy nhập API key.", 400);
      apiKey = old.apiKey;
    }
  }
  try {
    if (provider === "elevenlabs") await testSttKey({ provider: "elevenlabs", model, apiKey });
    else await callAi({ provider, model, baseUrl, apiKey }, "Trả lời đúng một từ: OK", "Kiểm tra kết nối.", 16);
  } catch (e) {
    return jsonError(e instanceof CaptionError || e instanceof SttError ? e.message : "Không kết nối được tới AI.", 400);
  }
  if (testOnly) return NextResponse.json({ ok: true, tested: true });
  const { error } = await admin.from("ai_user_keys").upsert(
    {
      workspace_id: auth.workspaceId,
      user_id: auth.user.id,
      provider,
      base_url: baseUrl,
      model,
      key_enc: encrypt(apiKey),
      key_hint: apiKey.slice(-4),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,provider" },
  );
  if (error) return missingTable(error) ? jsonError(MIGRATION_MSG, 409) : jsonError("Không lưu được key", 500);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const provider = new URL(req.url).searchParams.get("provider");
  if (!provider || !["anthropic", "openai", "openai_compatible", "elevenlabs"].includes(provider)) return jsonError("Yêu cầu không hợp lệ", 400);
  await createAdminClient().from("ai_user_keys").delete().eq("user_id", auth.user.id).eq("provider", provider);
  return NextResponse.json({ ok: true });
}
