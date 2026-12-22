import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_GLOSSARY_CHARS } from "@/lib/publish/transcript";
import { guard, jsonError, missingTable, readJson } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULTS = { autoAnalyze: false, language: "vi" as "auto" | "vi" | "en", glossary: "" };

/** Cài đặt AI đọc video của người dùng: tự phân tích khi tải lên, ngôn ngữ lời thoại. Chưa chạy migration 0037 thì trả mặc định. */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const { data, error } = await auth.supabase.from("social_ai_prefs").select("auto_analyze, language, glossary").eq("user_id", auth.user.id).maybeSingle();
  if (error) return missingTable(error) ? NextResponse.json({ prefs: DEFAULTS, migrationNeeded: true }) : jsonError("Không tải được cài đặt", 500);
  return NextResponse.json({ prefs: data ? { autoAnalyze: !!data.auto_analyze, language: data.language as "auto" | "vi" | "en", glossary: (data.glossary as string) ?? "" } : DEFAULTS });
}

const Input = z.object({ autoAnalyze: z.boolean(), language: z.enum(["auto", "vi", "en"]), glossary: z.string().max(MAX_GLOSSARY_CHARS) });

export async function PUT(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { error } = await createAdminClient()
    .from("social_ai_prefs")
    .upsert({ user_id: auth.user.id, workspace_id: auth.workspaceId, auto_analyze: parsed.data.autoAnalyze, language: parsed.data.language, glossary: parsed.data.glossary, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return missingTable(error) ? jsonError("Cần chạy migration 0037_video_ai.sql và 0049_stt_glossary.sql trên Supabase.", 409, { migrationNeeded: true }) : jsonError("Không lưu được cài đặt", 500);
  return NextResponse.json({ ok: true });
}
