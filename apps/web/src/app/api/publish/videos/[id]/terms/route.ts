import { NextResponse } from "next/server";
import { z } from "zod";
import { addGlossaryRule, applyGlossary, parseTranscript, type TermSuggestion } from "@/lib/publish/transcript";
import { guard, jsonError, readJson } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Input = z.object({ wrong: z.string().min(1).max(60), right: z.string().min(1).max(60), accept: z.boolean() });

/** Duyệt một gợi ý thuật ngữ: "accept" = sửa lời thoại của video này + nhớ vào từ điển; không thì chỉ bỏ gợi ý. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { wrong, right, accept } = parsed.data;
  const admin = createAdminClient();
  const { data, error } = await admin.from("social_videos").select("transcript, term_suggestions").eq("id", id).eq("workspace_id", auth.workspaceId).maybeSingle();
  if (error) return jsonError("Cần chạy migration 0050_term_suggestions.sql trên Supabase.", 409, { migrationNeeded: true });
  if (!data) return jsonError("Không tìm thấy video", 404);
  const rest = ((data.term_suggestions as TermSuggestion[] | null) ?? []).filter((x) => x.wrong !== wrong);
  const patch: Record<string, unknown> = { term_suggestions: rest };
  if (accept) {
    const tr = parseTranscript(data.transcript);
    if (tr) patch.transcript = applyGlossary(tr, `${wrong} => ${right}`);
    const { data: p } = await admin.from("social_ai_prefs").select("glossary").eq("user_id", auth.user.id).maybeSingle();
    const next = addGlossaryRule((p?.glossary as string | undefined) ?? "", wrong, right);
    const w = await admin.from("social_ai_prefs").upsert({ user_id: auth.user.id, workspace_id: auth.workspaceId, glossary: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (w.error) return jsonError("Không lưu được từ điển", 500);
  }
  const u = await admin.from("social_videos").update(patch).eq("id", id);
  if (u.error) return jsonError("Không lưu được", 500);
  return NextResponse.json({ ok: true, terms: rest });
}
