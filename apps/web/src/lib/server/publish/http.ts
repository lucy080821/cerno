import "server-only";
import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/account-utils";
import { requireEditor, type EditorAuth } from "@/lib/orders/request";
import { createRateLimiter } from "@/lib/server/rate-limit";

/** Tiện ích chung cho các route /api/publish/*: lỗi JSON, chặn trang khác gửi chéo, đọc body, giới hạn tần suất. */
export const jsonError = (message: string, status: number, extra?: Record<string, unknown>) =>
  NextResponse.json({ error: message, ...extra }, { status });

export type Authed = Extract<EditorAuth, { ok: true }>;

const writeLimit = createRateLimiter(120, 60_000);

/** Đăng nhập + quyền sửa workspace; yêu cầu ghi (`write`) còn phải cùng nguồn gốc và trong giới hạn tần suất. */
export async function guard(req: Request, opts: { write?: boolean; limiter?: (k: string) => boolean } = {}): Promise<Authed | NextResponse> {
  if (opts.write && !sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return jsonError("Yêu cầu không hợp lệ", 403);
  const auth = await requireEditor();
  if (!auth.ok) return auth.response;
  const limiter = opts.limiter ?? (opts.write ? writeLimit : null);
  if (limiter && limiter(auth.user.id)) return jsonError("Bạn thao tác hơi nhanh, thử lại sau ít phút nhé.", 429);
  return auth;
}

export async function readJson(req: Request, maxBytes = 64 * 1024): Promise<unknown> {
  const text = await req.text().catch(() => "");
  if (text.length > maxBytes) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Lỗi do thiếu bảng (chưa chạy migration 0036). */
export const missingTable = (e: { code?: string; message?: string } | null | undefined): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));

export const MIGRATION_MSG = "Tính năng Đăng bài cần chạy migration 0036_social_publisher.sql trên Supabase.";
