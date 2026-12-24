import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, jsonError, missingTable, readJson } from "@/lib/server/publish/http";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_LIBRARY_PREFS, LIBRARY_LAYOUTS, TOP_SLOTS, parseLibraryPrefs } from "@/lib/publish/library-prefs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tùy chỉnh bố cục Thư viện của người dùng. Chưa chạy migration 0046 thì trả mặc định. */
export async function GET(req: Request) {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const { data, error } = await auth.supabase.from("library_prefs").select("prefs").eq("user_id", auth.user.id).maybeSingle();
  if (error) return missingTable(error) ? NextResponse.json({ prefs: DEFAULT_LIBRARY_PREFS, migrationNeeded: true }) : jsonError("Không tải được tùy chỉnh", 500);
  return NextResponse.json({ prefs: parseLibraryPrefs(data?.prefs) });
}

const Input = z.object({ layout: z.enum(LIBRARY_LAYOUTS), showTop: z.boolean(), topIds: z.array(z.string().max(64)).max(TOP_SLOTS), hoverPlay: z.boolean().optional() });

export async function PUT(req: Request) {
  const auth = await guard(req, { write: true });
  if (auth instanceof NextResponse) return auth;
  const parsed = Input.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Yêu cầu không hợp lệ", 400);
  const { error } = await createAdminClient()
    .from("library_prefs")
    .upsert({ user_id: auth.user.id, prefs: parseLibraryPrefs(parsed.data), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return missingTable(error) ? jsonError("Cần chạy migration 0046_library_prefs.sql trên Supabase.", 409, { migrationNeeded: true }) : jsonError("Không lưu được tùy chỉnh", 500);
  return NextResponse.json({ ok: true });
}
