import { NextResponse } from "next/server";
import { syncPostStats } from "@/lib/publish/run-due";
import { guard } from "@/lib/server/publish/http";
import { liveRunDeps } from "@/lib/server/publish/live";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const limiter = createRateLimiter(6, 60_000);

/** Nút "Cập nhật ngay": kéo số liệu bài của workspace này, bỏ qua bài vừa hỏi trong 1 phút. */
export async function POST(req: Request) {
  const auth = await guard(req, { write: true, limiter });
  if (auth instanceof NextResponse) return auth;
  await ensureRuntimeConfig();
  const deps = liveRunDeps(undefined, { deadline: Date.now() + 60_000, statsWorkspaceId: auth.workspaceId });
  return NextResponse.json(await syncPostStats(deps, 100, 60_000));
}
