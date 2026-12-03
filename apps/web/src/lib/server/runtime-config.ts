import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cấu hình máy chủ lưu ở bảng `app_config` (migration 0032), dự phòng cho biến môi trường của hosting.
 * Trên Hostinger, tiến trình có lúc chạy bằng bản chụp biến cũ (biến mới thêm không tới), nên các khoá đặt ở bảng này
 * được nạp vào `process.env` lúc khởi động (instrumentation.ts) và làm mới tối đa mỗi phút ở các route cần tới.
 * Giá trị trong bảng THẮNG biến môi trường (đó là ý định mới nhất), trừ các khoá bảo vệ bên dưới.
 * Không bao giờ ghi giá trị ra nhật ký.
 */

const TTL_MS = 60_000;

/** Khoá không cho bảng ghi đè: kết nối DB, biến build-time (đã nhúng lúc build nên đổi lúc chạy vô nghĩa) và biến của Node/hệ thống. */
export function isProtectedKey(key: string): boolean {
  return (
    !/^[A-Z][A-Z0-9_]{1,63}$/.test(key) ||
    key.startsWith("NEXT_PUBLIC_") ||
    key.startsWith("NODE_") ||
    key.startsWith("NEXT_") ||
    key.startsWith("__") ||
    ["SUPABASE_SERVICE_ROLE_KEY", "PATH", "HOME", "PORT", "HOSTNAME", "PWD", "USER", "SHELL", "TZ", "LANG"].includes(key)
  );
}

/** Ghép các dòng của bảng vào `env` (hàm thuần, có test). Trả tên các khoá đã đặt. */
export function applyConfigRows(env: Record<string, string | undefined>, rows: readonly { key: unknown; value: unknown }[]): string[] {
  const applied: string[] = [];
  for (const r of rows) {
    if (typeof r.key !== "string" || typeof r.value !== "string" || isProtectedKey(r.key)) continue;
    const v = r.value.trim();
    if (!v) continue;
    env[r.key] = v;
    applied.push(r.key);
  }
  return applied;
}

let loadedAt = 0;
let inflight: Promise<void> | null = null;
let warned = false;

async function load(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.from("app_config").select("key, value").limit(500);
  if (error) {
    // Chưa chạy migration 0032 hoặc lỗi mạng: dùng biến môi trường như cũ, báo một lần.
    if (!warned) console.warn("[runtime-config] cannot read app_config:", error.message);
    warned = true;
    return;
  }
  warned = false;
  applyConfigRows(process.env, data ?? []);
}

/** Nạp/làm mới cấu hình từ DB (gộp các lượt gọi đồng thời; không ném lỗi). `force` bỏ qua thời hạn 1 phút. */
export async function ensureRuntimeConfig(force = false): Promise<void> {
  if (!force && Date.now() - loadedAt < TTL_MS) return;
  if (!inflight) {
    inflight = load()
      .catch((e) => console.warn("[runtime-config]", e instanceof Error ? e.message : "error"))
      .finally(() => {
        loadedAt = Date.now();
        inflight = null;
      });
  }
  await inflight;
}
