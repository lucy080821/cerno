import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fmtBytes } from "@/lib/admin/format";
import type { AdminRole } from "@/lib/admin/roles";
import type { sendMail } from "@/lib/server/mail";
import { configuredRootDomain } from "@/lib/verticals/registry";

const GB = 1024 ** 3;
/** Mốc báo (GB), tính theo 100 GB có sẵn của gói Pro Supabase. */
const MARKS = [70, 90] as const;
/** Phải tụt dưới mốc bấy nhiêu GB thì mốc đó mới được báo lại, để không gửi liên tục khi dung lượng lên xuống quanh mốc. */
const REARM_GB = 5;
const ROLES: AdminRole[] = ["owner", "tech", "analyst"];
/** Mốc cao nhất đã báo ("0" | "70" | "90"), lưu ở `app_config`. */
export const STORAGE_ALERT_KEY = "STORAGE_ALERT_LEVEL";

/** Mốc cần lưu sau lần đo này; lớn hơn `prev` nghĩa là phải gửi thư. */
export function nextLevel(bytes: number, prev: number): number {
  return Math.max(0, ...MARKS.filter((m) => bytes >= (m <= prev ? m - REARM_GB : m) * GB));
}

function storageEmail(bytes: number, level: number) {
  const root = configuredRootDomain();
  const link = root ? `https://admin.${root}/admin/infra` : null;
  const used = fmtBytes(bytes);
  const vi = `Kho video và ảnh của Cerno đang dùng ${used}, đã qua mốc ${level} GB. Gói Pro của Supabase gồm sẵn 100 GB. Hãy kiểm tra Spend Cap ở phần Billing của Supabase: nếu còn bật thì khi vượt 100 GB dự án có thể bị hạn chế, tắt đi thì phần vượt được tính thêm tiền.`;
  const en = `Cerno media storage is at ${used}, past the ${level} GB mark. The Supabase Pro plan includes 100 GB. Check Spend Cap under Billing in Supabase: while it is on, the project may be restricted above 100 GB; when it is off, the extra usage is billed.`;
  return {
    subject: `[Cerno] Dung lượng đã qua ${level} GB / Storage passed ${level} GB`,
    text: `${vi}\n\n${en}${link ? `\n\n${link}` : ""}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#14162b"><p>${vi}</p><p style="color:#5d6782">${en}</p>${link ? `<p><a href="${link}">Mở trong admin / Open in admin</a></p>` : ""}</div>`,
  };
}

/** Báo owner, kỹ thuật và phân tích dữ liệu khi kho media qua mốc 70 GB, 90 GB: mỗi mốc một thư. Trả mốc vừa báo, null nếu không gửi. */
export async function checkStorageAlert(db: SupabaseClient, send: typeof sendMail): Promise<number | null> {
  const { data, error } = await db.rpc("admin_overview", { p_days: 1 });
  const bytes = Number(data?.infra?.bucket_bytes ?? NaN);
  if (error || !Number.isFinite(bytes)) throw new Error(`admin_overview: ${error?.message ?? "thiếu bucket_bytes"}`);

  const saved = await db.from("app_config").select("value").eq("key", STORAGE_ALERT_KEY).maybeSingle();
  if (saved.error) throw new Error(saved.error.message);
  const prev = Number(saved.data?.value) || 0;
  const level = nextLevel(bytes, prev);
  if (level === prev) return null;

  if (!saved.data) {
    const { error: e } = await db.from("app_config").upsert({ key: STORAGE_ALERT_KEY, value: "0" }, { onConflict: "key", ignoreDuplicates: true });
    if (e) throw new Error(e.message);
  }
  // Chỉ đổi khi giá trị còn như lúc đọc: hai lượt cron chạy chồng thì một lượt gửi.
  const move = async (from: number, to: number) => {
    const r = await db.from("app_config").update({ value: String(to), updated_at: new Date().toISOString() }).eq("key", STORAGE_ALERT_KEY).eq("value", String(from)).select("key");
    if (r.error) throw new Error(r.error.message);
    return !!r.data?.length;
  };
  if (level < prev) {
    await move(prev, level);
    return null;
  }

  const admins = await db.from("admin_users").select("email").in("role", ROLES);
  if (admins.error) throw new Error(admins.error.message);
  const to = (admins.data ?? []).map((a) => a.email as string).filter(Boolean);
  if (!to.length || !(await move(prev, level))) return null;
  const res = await send({ to: to.join(", "), ...storageEmail(bytes, level) });
  if (res.ok) return level;
  await move(level, prev); // gửi hỏng: lượt cron sau thử lại
  return null;
}
